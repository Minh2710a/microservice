import { query, withTransaction } from '../config/db.js';
import { inventory, InventoryUnavailableError } from '../config/inventoryClient.js';
import { publish } from '../config/rabbitmq.js';
import { refundPayment } from '../config/paymentClient.js';
import {
  PAID_SUB_STATUSES,
  SELLER_VISIBLE_STATUSES,
  nextSellerStatuses,
  validateTransition,
  deriveParentStatus,
} from '../services/stateMachine.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SUB_ORDER_STATUSES = ['PENDING', 'CONFIRMED', 'PACKING', 'SHIPPING', 'DELIVERED', 'CANCELLED', 'PAYMENT_FAILED', 'EXPIRED'];
const TIMESTAMP_COLUMN = { PACKING: 'packing_at', SHIPPING: 'shipping_at', DELIVERED: 'delivered_at', CANCELLED: 'cancelled_at' };

const money = (v) => Number(v) || 0;
const isAdmin = (req) => req.user.role === 'admin';
const serverError = (res, error, label) => {
  if (error instanceof InventoryUnavailableError) {
    console.error(`[${label}] ${error.message}`);
    return res.status(503).json({
      success: false,
      code: 'INVENTORY_UNAVAILABLE',
      message: 'Inventory service is temporarily unavailable. Stock could not be returned, please retry.',
    });
  }
  console.error(`[${label}]:`, error);
  return res.status(500).json({ success: false, message: 'Server error while handling seller orders.' });
};

/** Whose orders are visible: a seller sees their own, an admin sees all (or one seller via ?seller_id=). */
const scopeSellerId = (req) => {
  if (!isAdmin(req)) return req.user.userId;
  const requested = req.query.seller_id;
  return typeof requested === 'string' && UUID_REGEX.test(requested) ? requested : null;
};

/* ------------------------------------------------------------------ */
/* Dashboard                                                           */
/* ------------------------------------------------------------------ */

/**
 * GET /api/orders/seller/dashboard?days=14
 * Revenue = merchandise value (subtotal) of PAID packages, by the day they were confirmed.
 */
export const getDashboard = async (req, res) => {
  try {
    const sellerId = scopeSellerId(req);
    const days = Math.min(Math.max(parseInt(req.query.days, 10) || 14, 1), 90);

    const [daily, statuses, totals, top] = await Promise.all([
      query(
        `SELECT d::date AS day,
                COALESCE(SUM(s.subtotal_amount), 0) AS revenue,
                COUNT(s.id)::int AS orders
         FROM generate_series(CURRENT_DATE - make_interval(days => $2::int - 1), CURRENT_DATE, INTERVAL '1 day') AS d
         LEFT JOIN sub_orders s
           ON ($1::uuid IS NULL OR s.seller_id = $1)
          AND s.status = ANY($3::varchar[])
          AND s.confirmed_at::date = d::date
         GROUP BY d ORDER BY d`,
        [sellerId, days, PAID_SUB_STATUSES]
      ),
      query(
        `SELECT status, COUNT(*)::int AS count FROM sub_orders
         WHERE ($1::uuid IS NULL OR seller_id = $1) GROUP BY status`,
        [sellerId]
      ),
      query(
        `SELECT COALESCE(SUM(subtotal_amount), 0) AS revenue,
                COALESCE(SUM(subtotal_amount) FILTER (WHERE confirmed_at >= NOW() - make_interval(days => $2::int)), 0) AS recent_revenue,
                COUNT(*)::int AS orders
         FROM sub_orders
         WHERE ($1::uuid IS NULL OR seller_id = $1) AND status = ANY($3::varchar[])`,
        [sellerId, days, PAID_SUB_STATUSES]
      ),
      query(
        `SELECT i.sku_id, i.product_title, i.variant_label,
                SUM(i.quantity)::int AS units, SUM(i.line_total) AS revenue
         FROM order_items i JOIN sub_orders s ON s.id = i.sub_order_id
         WHERE ($1::uuid IS NULL OR s.seller_id = $1) AND s.status = ANY($2::varchar[])
         GROUP BY i.sku_id, i.product_title, i.variant_label
         ORDER BY units DESC, revenue DESC LIMIT 5`,
        [sellerId, PAID_SUB_STATUSES]
      ),
    ]);

    const byStatus = Object.fromEntries(statuses.rows.map((r) => [r.status, r.count]));

    return res.status(200).json({
      success: true,
      dashboard: {
        days,
        totals: {
          revenue: money(totals.rows[0].revenue),
          recent_revenue: money(totals.rows[0].recent_revenue),
          paid_orders: totals.rows[0].orders,
          to_process: (byStatus.CONFIRMED || 0) + (byStatus.PACKING || 0),
          in_transit: byStatus.SHIPPING || 0,
          delivered: byStatus.DELIVERED || 0,
          cancelled: byStatus.CANCELLED || 0,
        },
        status_counts: byStatus,
        daily: daily.rows.map((r) => ({
          day: r.day instanceof Date ? r.day.toISOString().slice(0, 10) : String(r.day).slice(0, 10),
          revenue: money(r.revenue),
          orders: r.orders,
        })),
        top_products: top.rows.map((r) => ({ ...r, revenue: money(r.revenue) })),
      },
    });
  } catch (error) {
    return serverError(res, error, 'GetDashboard Controller Error');
  }
};

/* ------------------------------------------------------------------ */
/* Packages (sub-orders) of the seller                                 */
/* ------------------------------------------------------------------ */

/** GET /api/orders/seller/sub-orders?status=CONFIRMED&limit=20 */
export const listSubOrders = async (req, res) => {
  try {
    const sellerId = scopeSellerId(req);
    const status = SUB_ORDER_STATUSES.includes(req.query.status) ? req.query.status : null;
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 30, 1), 100);

    // Show paid packages plus seller-cancelled packages (hide unpaid/expired checkout drafts)
    const rows = await query(
      `SELECT s.*, o.order_code, o.shipping_address, o.payment_method
       FROM sub_orders s JOIN orders o ON o.id = s.parent_order_id
       WHERE ($1::uuid IS NULL OR s.seller_id = $1)
         AND s.status = ANY($2::varchar[])
         AND ($3::varchar IS NULL OR s.status = $3)
         AND (s.status <> 'CANCELLED' OR s.confirmed_at IS NOT NULL)
       ORDER BY CASE s.status WHEN 'CONFIRMED' THEN 0 WHEN 'PACKING' THEN 1 WHEN 'SHIPPING' THEN 2 WHEN 'DELIVERED' THEN 3 ELSE 4 END,
                s.created_at DESC
       LIMIT $4`,
      [sellerId, SELLER_VISIBLE_STATUSES, status, limit]
    );

    const ids = rows.rows.map((r) => r.id);
    const items = ids.length
      ? await query('SELECT * FROM order_items WHERE sub_order_id = ANY($1::uuid[]) ORDER BY product_title', [ids])
      : { rows: [] };
    const itemsBySub = new Map();
    for (const item of items.rows) {
      if (!itemsBySub.has(item.sub_order_id)) itemsBySub.set(item.sub_order_id, []);
      itemsBySub.get(item.sub_order_id).push({
        sku_id: item.sku_id,
        spu_id: item.spu_id,
        product_title: item.product_title,
        variant_label: item.variant_label,
        quantity: item.quantity,
        unit_price: money(item.unit_price),
        line_total: money(item.line_total),
      });
    }

    return res.status(200).json({
      success: true,
      sub_orders: rows.rows.map((s) => ({
        id: s.id,
        sub_order_code: s.sub_order_code,
        order_code: s.order_code,
        seller_name: s.seller_name,
        status: s.status,
        next_statuses: nextSellerStatuses(s.status),
        subtotal_amount: money(s.subtotal_amount),
        shipping_fee: money(s.shipping_fee),
        total_amount: money(s.total_amount),
        tracking_number: s.tracking_number,
        carrier: s.carrier,
        shipping_address: s.shipping_address,
        confirmed_at: s.confirmed_at,
        delivered_at: s.delivered_at,
        cancelled_at: s.cancelled_at,
        created_at: s.created_at,
        items: itemsBySub.get(s.id) || [],
      })),
    });
  } catch (error) {
    return serverError(res, error, 'ListSubOrders Controller Error');
  }
};

/**
 * PATCH /api/orders/seller/sub-orders/:subOrderId/status
 *   { to_status, tracking_number?, carrier?, note? }
 * Enforced by the state machine; the row is locked so two clicks cannot both succeed.
 * Cancelling a CONFIRMED package returns its stock (gRPC ReturnStock) and issues a refund.
 */
export const updateSubOrderStatus = async (req, res) => {
  const { subOrderId } = req.params;
  if (!UUID_REGEX.test(subOrderId)) {
    return res.status(404).json({ success: false, message: 'Package not found.' });
  }

  const toStatus = typeof req.body?.to_status === 'string' ? req.body.to_status.trim().toUpperCase() : '';
  const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 500) : null;
  if (!SUB_ORDER_STATUSES.includes(toStatus)) {
    return res.status(400).json({ success: false, code: 'INVALID_STATUS', message: 'to_status is not a valid status.' });
  }

  try {
    const outcome = await withTransaction(async (client) => {
      // Another seller's package looks exactly like a missing one
      const found = await client.query(
        `SELECT * FROM sub_orders WHERE id = $1 ${isAdmin(req) ? '' : 'AND seller_id = $2'} FOR UPDATE`,
        isAdmin(req) ? [subOrderId] : [subOrderId, req.user.userId]
      );
      if (found.rowCount === 0) return { status: 404, body: { success: false, message: 'Package not found.' } };
      const sub = found.rows[0];

      // Repeating the call that already succeeded is harmless
      if (sub.status === toStatus) return { status: 200, body: { success: true, replayed: true }, sub };

      const check = validateTransition(sub.status, toStatus, {
        trackingNumber: req.body?.tracking_number,
        carrier: req.body?.carrier,
        note,
      });
      if (!check.ok) {
        return {
          status: check.status,
          body: { success: false, code: check.code, message: check.message, allowed: check.allowed, current_status: sub.status },
        };
      }

      const itemsRes = await client.query(
        'SELECT spu_id, sku_id, variant_label, quantity FROM order_items WHERE sub_order_id = $1 ORDER BY sku_id',
        [subOrderId]
      );
      const subItems = itemsRes.rows;

      let refund = null;
      let historyNote = check.note || note;

      if (toStatus === 'CANCELLED') {
        // 1. Return committed stock back to inventory-service (idempotent per sub_order_id)
        const returned = await inventory.returnStock({
          subOrderId,
          orderId: sub.parent_order_id,
          items: subItems.map((i) => ({ sku_id: i.sku_id, quantity: i.quantity })),
          reason: check.note,
        });
        if (!returned.success) {
          return {
            status: 409,
            body: { success: false, code: returned.error_code || 'RETURN_STOCK_FAILED', message: returned.message },
          };
        }

        // 2. Issue refund for this package's total (merchandise + its shipping fee)
        const parentRes = await client.query('SELECT payment_method, payment_session_id FROM orders WHERE id = $1', [
          sub.parent_order_id,
        ]);
        const parent = parentRes.rows[0];
        refund = await refundPayment({
          idempotencyKey: `cancel_${sub.id}`,
          method: parent.payment_method,
          sessionId: parent.payment_session_id,
          amount: money(sub.total_amount),
          reason: check.note,
        });

        historyNote = `${check.note} · Refund ${refund.status}${refund.refundId ? ` (${refund.refundId})` : ''}`;

        await client.query(
          `INSERT INTO order_saga_logs (order_id, step_name, status, payload)
           VALUES ($1, 'SELLER_CANCEL_SUB_ORDER', 'COMPENSATED', $2)`,
          [
            sub.parent_order_id,
            JSON.stringify({
              sub_order_id: subOrderId,
              sub_order_code: sub.sub_order_code,
              reason: check.note,
              stock_returned: returned.changed,
              refund,
            }),
          ]
        );
      }

      const column = TIMESTAMP_COLUMN[toStatus];
      const updatedSub = await client.query(
        `UPDATE sub_orders
         SET status = $2, ${column} = NOW(),
             tracking_number = COALESCE($3, tracking_number), carrier = COALESCE($4, carrier),
             updated_at = NOW()
         WHERE id = $1
         RETURNING delivered_at`,
        [subOrderId, toStatus, check.tracking_number || null, check.carrier || null]
      );
      await client.query(
        `INSERT INTO sub_order_status_history
           (sub_order_id, from_status, to_status, actor_id, actor_role, tracking_number, carrier, note)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [subOrderId, sub.status, toStatus, req.user.userId, req.user.role, check.tracking_number || null, check.carrier || null, historyNote]
      );

      // Keep the parent order in step with its packages
      const siblings = await client.query(
        'SELECT status FROM sub_orders WHERE parent_order_id = $1',
        [sub.parent_order_id]
      );
      const parentStatus = deriveParentStatus(siblings.rows.map((r) => r.status));
      if (parentStatus) {
        const cancelExtra = parentStatus === 'CANCELLED' ? ', cancelled_at = NOW(), cancel_reason = COALESCE(cancel_reason, $3)' : '';
        await client.query(
          `UPDATE orders SET status = $2, updated_at = NOW()${cancelExtra} WHERE id = $1`,
          parentStatus === 'CANCELLED' ? [sub.parent_order_id, parentStatus, check.note] : [sub.parent_order_id, parentStatus]
        );
      }

      return {
        status: 200,
        body: {
          success: true,
          sub_order: { id: subOrderId, status: toStatus, next_statuses: nextSellerStatuses(toStatus) },
          ...(refund ? { refund } : {}),
        },
        sub,
        items: subItems,
        deliveredAt: updatedSub.rows[0]?.delivered_at ? new Date(updatedSub.rows[0].delivered_at).toISOString() : new Date().toISOString(),
        refund,
        changed: true,
      };
    });

    if (outcome.changed) {
      publish('x.domain.events', 'order.sub_order.status_changed', {
        subOrderId,
        subOrderCode: outcome.sub.sub_order_code,
        orderId: outcome.sub.parent_order_id,
        userId: outcome.sub.user_id,
        sellerId: outcome.sub.seller_id,
        toStatus,
        trackingNumber: req.body?.tracking_number || outcome.sub.tracking_number || null,
        carrier: req.body?.carrier || outcome.sub.carrier || null,
      });
    }

    if (outcome.changed && toStatus === 'DELIVERED') {
      // Push delivered items to RabbitMQ so review-service populates its local `verified_purchases` replica
      publish('x.domain.events', 'order.delivered', {
        subOrderId,
        orderId: outcome.sub.parent_order_id,
        userId: outcome.sub.user_id,
        sellerId: outcome.sub.seller_id,
        deliveredAt: outcome.deliveredAt,
        items: outcome.items.map((i) => ({
          spu_id: i.spu_id,
          sku_id: i.sku_id,
          variant_label: i.variant_label || '',
        })),
      });
    }

    if (outcome.changed && toStatus === 'CANCELLED') {
      publish('x.domain.events', 'order.sub_order.cancelled', {
        subOrderId,
        orderId: outcome.sub.parent_order_id,
        userId: outcome.sub.user_id,
        sellerId: outcome.sub.seller_id,
        refund: outcome.refund,
      });
    }

    return res.status(outcome.status).json(outcome.body);
  } catch (error) {
    return serverError(res, error, 'UpdateSubOrderStatus Controller Error');
  }
};
