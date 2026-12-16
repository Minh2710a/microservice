import { randomBytes } from 'crypto';
import { query, withTransaction } from '../config/db.js';
import { inventory, InventoryUnavailableError } from '../config/inventoryClient.js';
import { publish } from '../config/rabbitmq.js';
import { refundPayment } from '../config/paymentClient.js';
import {
  RETURN_REASONS,
  RETURN_WINDOW_DAYS,
  canTransitionReturn,
  isWithinReturnWindow,
  validateReturnShipment,
} from '../services/return.stateMachine.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_EVIDENCE = 5;

const text = (v) => (typeof v === 'string' ? v.trim() : '');
const money = (v) => Number(v) || 0;

const isHttpsUrl = (value) => {
  if (typeof value !== 'string' || value.length > 500) return false;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
};

const generateRmaCode = () => {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const date = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}`;
  return `RMA-${date}-${randomBytes(2).toString('hex').toUpperCase()}`;
};

const serializeReturn = (r) => ({
  id: r.id,
  rma_code: r.rma_code,
  sub_order_id: r.sub_order_id,
  sub_order_code: r.sub_order_code,
  parent_order_id: r.parent_order_id,
  order_code: r.order_code,
  seller_name: r.seller_name,
  user_id: r.user_id,
  seller_id: r.seller_id,
  reason_code: r.reason_code,
  description: r.description,
  evidence_urls: Array.isArray(r.evidence_urls) ? r.evidence_urls : [],
  status: r.status,
  refund_amount: money(r.refund_amount),
  refund_status: r.refund_status,
  refund_id: r.refund_id,
  restock_items: Boolean(r.restock_items),
  return_carrier: r.return_carrier,
  return_tracking_number: r.return_tracking_number,
  seller_note: r.seller_note,
  dispute_reason: r.dispute_reason,
  admin_note: r.admin_note,
  created_at: r.created_at,
  updated_at: r.updated_at,
});

const serverError = (res, error, label) => {
  if (error instanceof InventoryUnavailableError) {
    return res.status(503).json({
      success: false,
      code: 'INVENTORY_UNAVAILABLE',
      message: 'Inventory service is temporarily unavailable. Please retry in a moment.',
    });
  }
  console.error(`[${label}]:`, error);
  return res.status(500).json({ success: false, message: 'Server error while handling return request.' });
};

/* ------------------------------------------------------------------ */
/* Customer endpoints                                                  */
/* ------------------------------------------------------------------ */

/** POST /api/orders/returns   { sub_order_id, reason_code, description, evidence_urls? } */
export const createReturnRequest = async (req, res) => {
  const subOrderId = text(req.body?.sub_order_id);
  const reasonCode = text(req.body?.reason_code).toUpperCase();
  const description = text(req.body?.description);
  const evidence = Array.isArray(req.body?.evidence_urls)
    ? [...new Set(req.body.evidence_urls.map((u) => text(u)).filter(Boolean))]
    : [];

  const errors = {};
  if (!UUID_REGEX.test(subOrderId)) errors.sub_order_id = 'Valid sub_order_id is required.';
  if (!RETURN_REASONS.includes(reasonCode)) errors.reason_code = `Reason must be one of: ${RETURN_REASONS.join(', ')}.`;
  if (description.length < 10 || description.length > 2000) errors.description = 'Describe the issue in 10-2000 characters.';
  if (evidence.length > MAX_EVIDENCE) errors.evidence_urls = `At most ${MAX_EVIDENCE} evidence links allowed.`;
  else if (!evidence.every(isHttpsUrl)) errors.evidence_urls = 'Evidence links must be valid https:// URLs.';

  if (Object.keys(errors).length > 0) {
    return res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Please correct the highlighted fields.', errors });
  }

  try {
    const outcome = await withTransaction(async (client) => {
      const subRes = await client.query(
        'SELECT * FROM sub_orders WHERE id = $1 AND user_id = $2 FOR UPDATE',
        [subOrderId, req.user.userId]
      );
      if (subRes.rowCount === 0) return { status: 404, body: { success: false, message: 'Package not found.' } };
      const sub = subRes.rows[0];

      if (sub.status !== 'DELIVERED') {
        return {
          status: 409,
          body: { success: false, code: 'NOT_DELIVERED', message: 'You can only request a return after the package has been delivered.' },
        };
      }
      if (!isWithinReturnWindow(sub.delivered_at)) {
        return {
          status: 409,
          body: { success: false, code: 'RETURN_WINDOW_EXPIRED', message: `The ${RETURN_WINDOW_DAYS}-day return window has passed.` },
        };
      }

      const rmaCode = generateRmaCode();
      const inserted = await client.query(
        `INSERT INTO return_requests
           (rma_code, sub_order_id, parent_order_id, user_id, seller_id, reason_code, description, evidence_urls, status, refund_amount)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'REQUESTED', $9)
         RETURNING *`,
        [rmaCode, sub.id, sub.parent_order_id, req.user.userId, sub.seller_id, reasonCode, description, JSON.stringify(evidence), money(sub.total_amount)]
      );

      return { status: 201, body: { success: true, return_request: serializeReturn(inserted.rows[0]) }, created: inserted.rows[0] };
    });

    if (outcome.created) {
      publish('x.domain.events', 'return.requested', {
        returnId: outcome.created.id,
        rmaCode: outcome.created.rma_code,
        subOrderId,
        sellerId: outcome.created.seller_id,
        userId: req.user.userId,
      });
    }
    return res.status(outcome.status).json(outcome.body);
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ success: false, code: 'RETURN_ALREADY_EXISTS', message: 'A return request already exists for this package.' });
    }
    return serverError(res, error, 'CreateReturnRequest Controller Error');
  }
};

/** GET /api/orders/returns/my */
export const listMyReturns = async (req, res) => {
  try {
    const result = await query(
      `SELECT r.*, s.sub_order_code, s.seller_name, o.order_code
       FROM return_requests r
       JOIN sub_orders s ON s.id = r.sub_order_id
       JOIN orders o ON o.id = r.parent_order_id
       WHERE r.user_id = $1
       ORDER BY r.created_at DESC LIMIT 50`,
      [req.user.userId]
    );
    return res.status(200).json({ success: true, returns: result.rows.map(serializeReturn) });
  } catch (error) {
    return serverError(res, error, 'ListMyReturns Controller Error');
  }
};

/** PATCH /api/orders/returns/:id/ship   { carrier, tracking_number }   (APPROVED -> SHIPPED_BACK) */
export const shipReturnBack = async (req, res) => {
  const { id } = req.params;
  if (!UUID_REGEX.test(id)) return res.status(404).json({ success: false, message: 'Return request not found.' });

  const check = validateReturnShipment({ carrier: req.body?.carrier, trackingNumber: req.body?.tracking_number });
  if (!check.ok) return res.status(400).json({ success: false, code: check.code, message: check.message });

  try {
    const outcome = await withTransaction(async (client) => {
      const found = await client.query('SELECT * FROM return_requests WHERE id = $1 AND user_id = $2 FOR UPDATE', [id, req.user.userId]);
      if (found.rowCount === 0) return { status: 404, body: { success: false, message: 'Return request not found.' } };
      const r = found.rows[0];

      if (!canTransitionReturn(r.status, 'SHIPPED_BACK')) {
        return { status: 409, body: { success: false, code: 'INVALID_RETURN_STATE', message: `Cannot add return tracking while status is ${r.status}.` } };
      }

      const updated = await client.query(
        `UPDATE return_requests
         SET status = 'SHIPPED_BACK', return_carrier = $2, return_tracking_number = $3, updated_at = NOW()
         WHERE id = $1 RETURNING *`,
        [id, check.carrier, check.tracking_number]
      );
      return { status: 200, body: { success: true, return_request: serializeReturn(updated.rows[0]) }, updated: updated.rows[0] };
    });

    if (outcome.updated) {
      publish('x.domain.events', 'return.shipped_back', { returnId: id, sellerId: outcome.updated.seller_id, userId: req.user.userId });
    }
    return res.status(outcome.status).json(outcome.body);
  } catch (error) {
    return serverError(res, error, 'ShipReturnBack Controller Error');
  }
};

/** POST /api/orders/returns/:id/dispute   { dispute_reason }   (REJECTED -> DISPUTED: A-to-Z Guarantee) */
export const openDispute = async (req, res) => {
  const { id } = req.params;
  if (!UUID_REGEX.test(id)) return res.status(404).json({ success: false, message: 'Return request not found.' });

  const disputeReason = text(req.body?.dispute_reason);
  if (disputeReason.length < 10 || disputeReason.length > 2000) {
    return res.status(400).json({ success: false, message: 'Explain your A-to-Z claim in 10-2000 characters.' });
  }

  try {
    const outcome = await withTransaction(async (client) => {
      const found = await client.query('SELECT * FROM return_requests WHERE id = $1 AND user_id = $2 FOR UPDATE', [id, req.user.userId]);
      if (found.rowCount === 0) return { status: 404, body: { success: false, message: 'Return request not found.' } };
      const r = found.rows[0];

      if (!canTransitionReturn(r.status, 'DISPUTED')) {
        return {
          status: 409,
          body: { success: false, code: 'INVALID_RETURN_STATE', message: 'An A-to-Z Guarantee claim can only be opened after the seller rejects the return.' },
        };
      }

      const updated = await client.query(
        `UPDATE return_requests SET status = 'DISPUTED', dispute_reason = $2, updated_at = NOW() WHERE id = $1 RETURNING *`,
        [id, disputeReason]
      );
      return { status: 200, body: { success: true, return_request: serializeReturn(updated.rows[0]) }, updated: updated.rows[0] };
    });

    if (outcome.updated) {
      publish('x.domain.events', 'return.disputed', { returnId: id, sellerId: outcome.updated.seller_id, userId: req.user.userId });
    }
    return res.status(outcome.status).json(outcome.body);
  } catch (error) {
    return serverError(res, error, 'OpenDispute Controller Error');
  }
};

/* ------------------------------------------------------------------ */
/* Seller endpoints                                                    */
/* ------------------------------------------------------------------ */

/** GET /api/orders/seller/returns?status=REQUESTED */
export const listSellerReturns = async (req, res) => {
  try {
    const isAdmin = req.user.role === 'admin';
    const status = typeof req.query.status === 'string' && req.query.status ? req.query.status.toUpperCase() : null;
    const result = await query(
      `SELECT r.*, s.sub_order_code, s.seller_name, o.order_code
       FROM return_requests r
       JOIN sub_orders s ON s.id = r.sub_order_id
       JOIN orders o ON o.id = r.parent_order_id
       WHERE ($1::uuid IS NULL OR r.seller_id = $1)
         AND ($2::varchar IS NULL OR r.status = $2)
       ORDER BY CASE r.status WHEN 'REQUESTED' THEN 0 WHEN 'SHIPPED_BACK' THEN 1 WHEN 'DISPUTED' THEN 2 ELSE 3 END,
                r.created_at DESC
       LIMIT 50`,
      [isAdmin ? null : req.user.userId, status]
    );
    return res.status(200).json({ success: true, returns: result.rows.map(serializeReturn) });
  } catch (error) {
    return serverError(res, error, 'ListSellerReturns Controller Error');
  }
};

/** PATCH /api/orders/seller/returns/:id/decision   { decision: 'approve' | 'reject', note? } */
export const sellerReturnDecision = async (req, res) => {
  const { id } = req.params;
  if (!UUID_REGEX.test(id)) return res.status(404).json({ success: false, message: 'Return request not found.' });

  const decision = text(req.body?.decision).toLowerCase();
  const note = text(req.body?.note).slice(0, 1000);
  if (!['approve', 'reject'].includes(decision)) {
    return res.status(400).json({ success: false, message: "decision must be 'approve' or 'reject'." });
  }
  if (decision === 'reject' && note.length < 3) {
    return res.status(400).json({ success: false, message: 'A reason (at least 3 characters) is required to reject a return.' });
  }

  const nextStatus = decision === 'approve' ? 'APPROVED' : 'REJECTED';
  const isAdmin = req.user.role === 'admin';

  try {
    const outcome = await withTransaction(async (client) => {
      const found = await client.query(
        `SELECT * FROM return_requests WHERE id = $1 ${isAdmin ? '' : 'AND seller_id = $2'} FOR UPDATE`,
        isAdmin ? [id] : [id, req.user.userId]
      );
      if (found.rowCount === 0) return { status: 404, body: { success: false, message: 'Return request not found.' } };
      const r = found.rows[0];

      if (!canTransitionReturn(r.status, nextStatus)) {
        return { status: 409, body: { success: false, code: 'INVALID_RETURN_STATE', message: `Return is already ${r.status}.` } };
      }

      const updated = await client.query(
        `UPDATE return_requests SET status = $2, seller_note = $3, updated_at = NOW() WHERE id = $1 RETURNING *`,
        [id, nextStatus, note || null]
      );
      return { status: 200, body: { success: true, return_request: serializeReturn(updated.rows[0]) }, updated: updated.rows[0] };
    });

    if (outcome.updated) {
      publish('x.domain.events', `return.${decision}d`, {
        returnId: id,
        rmaCode: outcome.updated.rma_code,
        userId: outcome.updated.user_id,
        orderId: outcome.updated.parent_order_id,
      });
    }
    return res.status(outcome.status).json(outcome.body);
  } catch (error) {
    return serverError(res, error, 'SellerReturnDecision Controller Error');
  }
};

/**
 * POST /api/orders/seller/returns/:id/receive   { restock_items?: boolean, note? }
 * Seller confirms the returned package arrived -> optionally returns stock via gRPC -> issues refund -> REFUNDED.
 */
export const sellerReceiveAndRefund = async (req, res) => {
  const { id } = req.params;
  if (!UUID_REGEX.test(id)) return res.status(404).json({ success: false, message: 'Return request not found.' });

  const restockItems = req.body?.restock_items === true;
  const note = text(req.body?.note).slice(0, 1000);
  const isAdmin = req.user.role === 'admin';

  try {
    const outcome = await withTransaction(async (client) => {
      const found = await client.query(
        `SELECT * FROM return_requests WHERE id = $1 ${isAdmin ? '' : 'AND seller_id = $2'} FOR UPDATE`,
        isAdmin ? [id] : [id, req.user.userId]
      );
      if (found.rowCount === 0) return { status: 404, body: { success: false, message: 'Return request not found.' } };
      const r = found.rows[0];

      if (!canTransitionReturn(r.status, 'REFUNDED')) {
        return {
          status: 409,
          body: { success: false, code: 'INVALID_RETURN_STATE', message: `Cannot mark received while return status is ${r.status}.` },
        };
      }

      if (restockItems) {
        const itemsRes = await client.query('SELECT sku_id, quantity FROM order_items WHERE sub_order_id = $1 ORDER BY sku_id', [r.sub_order_id]);
        const returned = await inventory.returnStock({
          subOrderId: r.sub_order_id,
          orderId: r.parent_order_id,
          items: itemsRes.rows.map((i) => ({ sku_id: i.sku_id, quantity: i.quantity })),
          reason: `Return ${r.rma_code} restocked`,
        });
        if (!returned.success) {
          return { status: 409, body: { success: false, code: returned.error_code || 'RESTOCK_FAILED', message: returned.message } };
        }
      }

      const parentRes = await client.query('SELECT payment_method, payment_session_id FROM orders WHERE id = $1', [r.parent_order_id]);
      const parent = parentRes.rows[0];
      const refund = await refundPayment({
        idempotencyKey: `return_${r.id}`,
        method: parent.payment_method,
        sessionId: parent.payment_session_id,
        amount: money(r.refund_amount),
        reason: `Return ${r.rma_code}`,
      });

      const updated = await client.query(
        `UPDATE return_requests
         SET status = 'REFUNDED', restock_items = $2, refund_status = $3, refund_id = $4,
             seller_note = COALESCE($5, seller_note), updated_at = NOW()
         WHERE id = $1 RETURNING *`,
        [id, restockItems, refund.status, refund.refundId || null, note || null]
      );

      await client.query(
        `INSERT INTO order_saga_logs (order_id, step_name, status, payload)
         VALUES ($1, 'RETURN_REFUND', 'COMPENSATED', $2)`,
        [r.parent_order_id, JSON.stringify({ rma_code: r.rma_code, restock_items: restockItems, refund })]
      );

      return { status: 200, body: { success: true, return_request: serializeReturn(updated.rows[0]), refund }, updated: updated.rows[0], refund };
    });

    if (outcome.updated) {
      publish('x.domain.events', 'return.refunded', {
        returnId: id,
        rmaCode: outcome.updated.rma_code,
        userId: outcome.updated.user_id,
        orderId: outcome.updated.parent_order_id,
        refund: outcome.refund,
      });
    }
    return res.status(outcome.status).json(outcome.body);
  } catch (error) {
    return serverError(res, error, 'SellerReceiveAndRefund Controller Error');
  }
};

/* ------------------------------------------------------------------ */
/* Admin A-to-Z Guarantee Dispute Resolution                           */
/* ------------------------------------------------------------------ */

/** GET /api/orders/admin/disputes?status=DISPUTED */
export const listAdminDisputes = async (req, res) => {
  try {
    const status = typeof req.query.status === 'string' && req.query.status ? req.query.status.toUpperCase() : 'DISPUTED';
    const result = await query(
      `SELECT r.*, s.sub_order_code, s.seller_name, o.order_code
       FROM return_requests r
       JOIN sub_orders s ON s.id = r.sub_order_id
       JOIN orders o ON o.id = r.parent_order_id
       WHERE r.status = $1
       ORDER BY r.updated_at ASC LIMIT 50`,
      [status]
    );
    return res.status(200).json({ success: true, disputes: result.rows.map(serializeReturn) });
  } catch (error) {
    return serverError(res, error, 'ListAdminDisputes Controller Error');
  }
};

/** POST /api/orders/admin/disputes/:id/resolve   { decision: 'refund_customer' | 'deny_claim', note } */
export const resolveDispute = async (req, res) => {
  const { id } = req.params;
  if (!UUID_REGEX.test(id)) return res.status(404).json({ success: false, message: 'Dispute not found.' });

  const decision = text(req.body?.decision).toLowerCase();
  const note = text(req.body?.note).slice(0, 1000);
  if (!['refund_customer', 'deny_claim'].includes(decision)) {
    return res.status(400).json({ success: false, message: "decision must be 'refund_customer' or 'deny_claim'." });
  }
  if (note.length < 3) {
    return res.status(400).json({ success: false, message: 'An admin resolution note (at least 3 characters) is required.' });
  }

  const nextStatus = decision === 'refund_customer' ? 'REFUNDED' : 'CLOSED_DENIED';

  try {
    const outcome = await withTransaction(async (client) => {
      const found = await client.query('SELECT * FROM return_requests WHERE id = $1 FOR UPDATE', [id]);
      if (found.rowCount === 0) return { status: 404, body: { success: false, message: 'Dispute not found.' } };
      const r = found.rows[0];

      if (!canTransitionReturn(r.status, nextStatus)) {
        return { status: 409, body: { success: false, code: 'INVALID_RETURN_STATE', message: `This claim is already ${r.status}.` } };
      }

      let refund = null;
      if (decision === 'refund_customer') {
        const parentRes = await client.query('SELECT payment_method, payment_session_id FROM orders WHERE id = $1', [r.parent_order_id]);
        const parent = parentRes.rows[0];
        refund = await refundPayment({
          idempotencyKey: `return_${r.id}`,
          method: parent.payment_method,
          sessionId: parent.payment_session_id,
          amount: money(r.refund_amount),
          reason: `A-to-Z Guarantee claim ${r.rma_code}`,
        });
        await client.query(
          `INSERT INTO order_saga_logs (order_id, step_name, status, payload)
           VALUES ($1, 'A_TO_Z_REFUND', 'COMPENSATED', $2)`,
          [r.parent_order_id, JSON.stringify({ rma_code: r.rma_code, admin_note: note, refund })]
        );
      }

      const updated = await client.query(
        `UPDATE return_requests
         SET status = $2, admin_note = $3, resolved_by = $4,
             refund_status = COALESCE($5, refund_status), refund_id = COALESCE($6, refund_id),
             updated_at = NOW()
         WHERE id = $1 RETURNING *`,
        [id, nextStatus, note, req.user.userId, refund?.status || null, refund?.refundId || null]
      );

      return { status: 200, body: { success: true, dispute: serializeReturn(updated.rows[0]), ...(refund ? { refund } : {}) }, updated: updated.rows[0] };
    });

    if (outcome.updated) {
      publish('x.domain.events', 'return.dispute_resolved', {
        returnId: id,
        rmaCode: outcome.updated.rma_code,
        status: nextStatus,
        userId: outcome.updated.user_id,
        sellerId: outcome.updated.seller_id,
        orderId: outcome.updated.parent_order_id,
      });
    }
    return res.status(outcome.status).json(outcome.body);
  } catch (error) {
    return serverError(res, error, 'ResolveDispute Controller Error');
  }
};
