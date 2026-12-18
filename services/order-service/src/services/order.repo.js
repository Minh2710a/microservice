import { query } from '../config/db.js';
import QRCode from 'qrcode';

const money = (value) => (value === null || value === undefined ? 0 : Number(value));

const serializeOrder = (o) => ({
  id: o.id,
  order_code: o.order_code,
  status: o.status,
  subtotal_amount: money(o.subtotal_amount),
  shipping_fee: money(o.shipping_fee),
  discount_amount: money(o.discount_amount),
  total_amount: money(o.total_amount),
  currency: o.currency,
  payment_method: o.payment_method,
  payment_received_at: o.payment_received_at,
  payment_review_required: Boolean(o.payment_review_required),
  reservation_expires_at: o.reservation_expires_at,
  shipping_address: o.shipping_address,
  paid_at: o.paid_at,
  cancelled_at: o.cancelled_at,
  cancel_reason: o.cancel_reason,
  created_at: o.created_at,
  updated_at: o.updated_at,
});

const serializeSubOrder = (s) => ({
  id: s.id,
  sub_order_code: s.sub_order_code,
  seller_id: s.seller_id,
  seller_name: s.seller_name,
  status: s.status,
  subtotal_amount: money(s.subtotal_amount),
  shipping_fee: money(s.shipping_fee),
  discount_amount: money(s.discount_amount),
  total_amount: money(s.total_amount),
  tracking_number: s.tracking_number,
  carrier: s.carrier,
  confirmed_at: s.confirmed_at,
  shipping_at: s.shipping_at,
  delivered_at: s.delivered_at,
  created_at: s.created_at,
  items: [],
  history: [],
});

const serializeItem = (i) => ({
  id: i.id,
  spu_id: i.spu_id,
  sku_id: i.sku_id,
  product_title: i.product_title,
  variant_label: i.variant_label,
  thumbnail_url: i.thumbnail_url,
  unit_price: money(i.unit_price),
  quantity: i.quantity,
  line_total: money(i.line_total),
});

/** Attach sub-orders (+items, +history when asked) to a list of parent order rows. */
const hydrate = async (orderRows, { withHistory = false, run = query } = {}) => {
  if (orderRows.length === 0) return [];
  const orderIds = orderRows.map((o) => o.id);

  const [subOrders, items] = await Promise.all([
    run('SELECT * FROM sub_orders WHERE parent_order_id = ANY($1::uuid[]) ORDER BY sub_order_code', [orderIds]),
    run('SELECT * FROM order_items WHERE parent_order_id = ANY($1::uuid[]) ORDER BY product_title, variant_label', [orderIds]),
  ]);

  const subById = new Map();
  const subsByOrder = new Map();
  for (const row of subOrders.rows) {
    const sub = serializeSubOrder(row);
    sub.return_request = null;
    subById.set(row.id, sub);
    if (!subsByOrder.has(row.parent_order_id)) subsByOrder.set(row.parent_order_id, []);
    subsByOrder.get(row.parent_order_id).push(sub);
  }
  for (const row of items.rows) {
    subById.get(row.sub_order_id)?.items.push(serializeItem(row));
  }

  if (withHistory && subOrders.rows.length > 0) {
    const subIds = subOrders.rows.map((s) => s.id);
    const [history, returns] = await Promise.all([
      run(
        `SELECT sub_order_id, from_status, to_status, actor_role, note, tracking_number, carrier, created_at
         FROM sub_order_status_history
         WHERE sub_order_id = ANY($1::uuid[]) ORDER BY created_at ASC`,
        [subIds]
      ),
      run(
        `SELECT id, rma_code, sub_order_id, reason_code, description, evidence_urls, status,
                refund_amount, refund_status, refund_id, restock_items,
                return_carrier, return_tracking_number, seller_note, dispute_reason, admin_note,
                created_at, updated_at
         FROM return_requests WHERE sub_order_id = ANY($1::uuid[])`,
        [subIds]
      ).catch(() => ({ rows: [] })),
    ]);
    for (const row of history.rows) {
      subById.get(row.sub_order_id)?.history.push({
        from_status: row.from_status,
        to_status: row.to_status,
        actor_role: row.actor_role,
        note: row.note,
        tracking_number: row.tracking_number,
        carrier: row.carrier,
        created_at: row.created_at,
      });
    }
    for (const r of returns.rows) {
      const target = subById.get(r.sub_order_id);
      if (target) {
        target.return_request = { ...r, refund_amount: money(r.refund_amount) };
      }
    }
  }

  return orderRows.map((o) => ({ ...serializeOrder(o), sub_orders: subsByOrder.get(o.id) || [] }));
};

/**
 * Full order (sub-orders, items, status history, saga log).
 * Pass `userId` to enforce ownership. Returns null when it does not exist / is not yours.
 */
export const getOrderDetail = async (orderId, { userId = null, run = query } = {}) => {
  const params = userId ? [orderId, userId] : [orderId];
  const found = await run(`SELECT * FROM orders WHERE id = $1 ${userId ? 'AND user_id = $2' : ''}`, params);
  if (found.rowCount === 0) return null;

  const [order] = await hydrate(found.rows, { withHistory: true, run });
  // Only the order owner needs a code. Keep the bearer URL out of order JSON and history.
  const { payment_url } = found.rows[0];
  if (userId && order.payment_method === 'qr' && order.status === 'AWAITING_PAYMENT' &&
      payment_url && new Date(order.reservation_expires_at).getTime() > Date.now()) {
    order.payment_qr = await QRCode.toDataURL(payment_url, { width: 512, margin: 4, errorCorrectionLevel: 'M' });
  }
  const [saga, vouchers] = await Promise.all([
    run(
      `SELECT step_name, status, error_message, created_at
       FROM order_saga_logs WHERE order_id = $1 ORDER BY created_at ASC`,
      [orderId]
    ),
    run(
      `SELECT r.discount_amount, r.status, v.code, v.title, v.scope
       FROM voucher_redemptions r JOIN vouchers v ON v.id = r.voucher_id
       WHERE r.order_id = $1 ORDER BY v.scope DESC, v.code ASC`,
      [orderId]
    ),
  ]);
  order.saga_log = saga.rows;
  order.vouchers = vouchers.rows.map((v) => ({
    code: v.code,
    title: v.title,
    scope: v.scope,
    status: v.status,
    discount_amount: money(v.discount_amount),
  }));
  return order;
};

/** My orders, newest first. */
export const listOrders = async (userId, limit = 50) => {
  const found = await query('SELECT * FROM orders WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2', [userId, limit]);
  return hydrate(found.rows);
};
