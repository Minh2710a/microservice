import { randomBytes, randomUUID } from 'crypto';
import { query, withTransaction } from '../config/db.js';
import { inventory, InventoryUnavailableError } from '../config/inventoryClient.js';
import { publish } from '../config/rabbitmq.js';
import { createPaymentSession } from '../config/paymentClient.js';
import { matchesOrderPayment } from './paymentValidation.js';
import { getOrderDetail } from './order.repo.js';
import {
  reserveVouchersForOrder,
  commitVouchersInTx,
  releaseVouchersInTx,
  releaseVouchersRedis,
  clearVoucherLocksRedis,
} from './voucher.service.js';

/* ------------------------------------------------------------------ */
/* Configuration                                                       */
/* ------------------------------------------------------------------ */

export const SHIPPING_FEE = Number(process.env.SHIPPING_FEE ?? 30000);
export const FREE_SHIPPING_THRESHOLD = Number(process.env.FREE_SHIPPING_THRESHOLD ?? 1000000);
export const RESERVATION_TTL_SECONDS = Math.min(
  Math.max(Number(process.env.RESERVATION_TTL_SECONDS) || 900, 30),
  3600
);

/** One shipping fee per seller package, free for big packages. */
export const shippingFor = (subtotal) => (subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : SHIPPING_FEE);

const reply = (statusCode, body) => ({ statusCode, body });

const INVENTORY_DOWN = {
  success: false,
  code: 'INVENTORY_UNAVAILABLE',
  message: 'Inventory service is temporarily unavailable. Please try again in a moment.',
};

const generateOrderCode = () => {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const date = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}`;
  return `AMZ-${date}-${randomBytes(3).toString('hex').toUpperCase()}`;
};

/* ------------------------------------------------------------------ */
/* Small DB helpers (all accept an optional transaction `run`)         */
/* ------------------------------------------------------------------ */

const logSaga = (run, orderId, step, status, { payload = null, error = null } = {}) =>
  run(
    `INSERT INTO order_saga_logs (order_id, step_name, status, payload, error_message)
     VALUES ($1, $2, $3, $4, $5)`,
    [orderId, step, status, payload ? JSON.stringify(payload) : null, error]
  );

const FAILED_SUB_STATUSES = ['CANCELLED', 'PAYMENT_FAILED', 'EXPIRED'];

/** Move every sub-order of a parent order to `to` and write the audit trail. */
const setSubOrdersStatus = async (run, orderId, to, { actorRole = 'system', actorId = null, note = null } = {}) => {
  const subs = await run('SELECT id, status FROM sub_orders WHERE parent_order_id = $1 FOR UPDATE', [orderId]);

  let extra = '';
  if (to === 'CONFIRMED') extra = ', confirmed_at = NOW()';
  else if (FAILED_SUB_STATUSES.includes(to)) extra = ', cancelled_at = NOW()';

  for (const sub of subs.rows) {
    if (sub.status === to) continue;
    await run(`UPDATE sub_orders SET status = $2, updated_at = NOW()${extra} WHERE id = $1`, [sub.id, to]);
    await run(
      `INSERT INTO sub_order_status_history (sub_order_id, from_status, to_status, actor_id, actor_role, note)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [sub.id, sub.status, to, actorId, actorRole, note]
    );
  }
};

/** Set the parent order's terminal / next status together with its sub-orders. */
const transitionOrder = async (run, orderId, { status, subStatus, reason = null, paid = false, note = null, actorRole = 'system', actorId = null }) => {
  let extra = '';
  if (paid) extra += ', paid_at = NOW()';
  if (['CANCELLED', 'PAYMENT_FAILED', 'EXPIRED', 'OUT_OF_STOCK'].includes(status)) extra += ', cancelled_at = NOW()';

  await run(
    `UPDATE orders SET status = $2, cancel_reason = COALESCE($3, cancel_reason), updated_at = NOW()${extra}
     WHERE id = $1`,
    [orderId, status, reason]
  );
  await setSubOrdersStatus(run, orderId, subStatus, { actorRole, actorId, note: note || reason });
};

/** Fail a just-created order (own transaction) and write the saga entry. */
const failOrder = async (orderId, { status, subStatus, reason, step, stepStatus = 'FAILED', error = null, payload = null }) =>
  withTransaction(async (client) => {
    const run = client.query.bind(client);
    await transitionOrder(run, orderId, { status, subStatus, reason });
    await logSaga(run, orderId, step, stepStatus, { payload, error: error || reason });
  });

const releaseQuietly = async (reservationId, orderId, reason) => {
  try {
    await inventory.releaseReservation({ reservationId, orderId, reason, expired: false });
  } catch (error) {
    // The inventory-service expiry worker will release it when the window elapses anyway
    console.warn(`[Saga] Could not release reservation ${reservationId} for order ${orderId}: ${error.message}`);
  }
};

/* ------------------------------------------------------------------ */
/* Saga: place an order                                                */
/*   CREATE_ORDER (PENDING) -> RESERVE_STOCK (gRPC) -> INIT_PAYMENT    */
/*   -> AWAITING_PAYMENT. Any failure compensates what was done.       */
/* ------------------------------------------------------------------ */

/**
 * @param {object} ctx
 * @param {string} ctx.userId
 * @param {string} ctx.idempotencyKey
 * @param {{sku_id:string, quantity:number}[]} ctx.items  already validated & merged
 * @param {object} ctx.shippingAddress                    already validated snapshot
 * @param {string} ctx.paymentMethod
 * @param {string} [ctx.ipAddress]
 * @returns {Promise<{statusCode:number, body:object}>}
 */
export const placeOrder = async ({ userId, idempotencyKey, items, voucherCodes = [], shippingAddress, paymentMethod, ipAddress }) => {
  /* ---- 0. Authoritative prices come from inventory-service, never from the client ---- */
  let snapshots;
  try {
    snapshots = await inventory.getSkuSnapshots(items.map((i) => i.sku_id));
  } catch (error) {
    console.error('[Saga] getSkuSnapshots failed:', error.message);
    return reply(503, INVENTORY_DOWN);
  }
  const bySku = new Map(snapshots.map((s) => [s.sku_id, s]));
  const unknown = items.find((i) => !bySku.has(i.sku_id));
  if (unknown) {
    return reply(400, {
      success: false,
      code: 'SKU_NOT_FOUND',
      message: `Product ${unknown.sku_id} does not exist.`,
      failed_sku_id: unknown.sku_id,
    });
  }

  /* ---- 1. Order splitting: one package (sub-order) per seller ---- */
  const groups = new Map();
  for (const item of items) {
    const snap = bySku.get(item.sku_id);
    if (!groups.has(snap.seller_id)) {
      groups.set(snap.seller_id, { seller_id: snap.seller_id, seller_name: snap.seller_name, lines: [], subtotal: 0 });
    }
    const group = groups.get(snap.seller_id);
    const lineTotal = Number(snap.unit_price) * item.quantity;
    group.lines.push({ snap, quantity: item.quantity, lineTotal });
    group.subtotal += lineTotal;
  }
  const packages = [...groups.values()].sort((a, b) => a.seller_name.localeCompare(b.seller_name));
  packages.forEach((p) => {
    p.shipping = shippingFor(p.subtotal);
    p.total = p.subtotal + p.shipping;
  });
  const subtotal = packages.reduce((sum, p) => sum + p.subtotal, 0);
  const shippingFee = packages.reduce((sum, p) => sum + p.shipping, 0);
  const total = subtotal + shippingFee;

  /* ---- 2. CREATE_ORDER: parent + sub-orders + items, status PENDING ---- */
  const orderId = randomUUID();
  const orderCode = generateOrderCode();

  try {
    await withTransaction(async (client) => {
      const run = client.query.bind(client);

      await client.query(
        `INSERT INTO orders
           (id, order_code, user_id, idempotency_key, status, subtotal_amount, shipping_fee,
            total_amount, payment_method, shipping_address)
         VALUES ($1, $2, $3, $4, 'PENDING', $5, $6, $7, $8, $9)`,
        [orderId, orderCode, userId, idempotencyKey, subtotal, shippingFee, total, paymentMethod, JSON.stringify(shippingAddress)]
      );

      for (const [index, pkg] of packages.entries()) {
        const subOrderId = randomUUID();
        pkg.subOrderId = subOrderId;
        await client.query(
          `INSERT INTO sub_orders
             (id, sub_order_code, parent_order_id, user_id, seller_id, seller_name, status,
              subtotal_amount, shipping_fee, discount_amount, total_amount)
           VALUES ($1, $2, $3, $4, $5, $6, 'PENDING', $7, $8, 0, $9)`,
          [subOrderId, `${orderCode}-S${index + 1}`, orderId, userId, pkg.seller_id, pkg.seller_name, pkg.subtotal, pkg.shipping, pkg.total]
        );
        await client.query(
          `INSERT INTO sub_order_status_history (sub_order_id, from_status, to_status, actor_id, actor_role, note)
           VALUES ($1, NULL, 'PENDING', $2, 'customer', 'Order placed')`,
          [subOrderId, userId]
        );

        for (const line of pkg.lines) {
          await client.query(
            `INSERT INTO order_items
               (sub_order_id, parent_order_id, spu_id, sku_id, seller_id, product_title,
                variant_label, thumbnail_url, unit_price, quantity, line_total)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
            [
              subOrderId, orderId, line.snap.spu_id, line.snap.sku_id, pkg.seller_id,
              line.snap.product_title, line.snap.variant_label || null, line.snap.thumbnail_url || null,
              Number(line.snap.unit_price), line.quantity, line.lineTotal,
            ]
          );
        }
      }

      await logSaga(run, orderId, 'CREATE_ORDER', 'SUCCEEDED', {
        payload: { order_code: orderCode, packages: packages.length, total },
      });
    });
  } catch (error) {
    // Same user + same Idempotency-Key already produced an order (Redis lost its data,
    // or two requests slipped through): answer with that order instead of creating a 2nd.
    if (error.code === '23505') {
      const existing = await query('SELECT id FROM orders WHERE user_id = $1 AND idempotency_key = $2', [
        userId,
        idempotencyKey,
      ]);
      if (existing.rowCount > 0) {
        const order = await getOrderDetail(existing.rows[0].id, { userId });
        return reply(200, { success: true, order, replayed: true });
      }
    }
    throw error;
  }

  /* ---- 3. RESERVE_STOCK: gRPC -> Redis Lua (Tier 1) + NeonDB lock (Tier 2) ---- */
  let reservation;
  try {
    reservation = await inventory.reserveStock({
      orderId,
      userId,
      items: items.map((i) => ({ sku_id: i.sku_id, quantity: i.quantity })),
      ttlSeconds: RESERVATION_TTL_SECONDS,
    });
  } catch (error) {
    // Outcome unknown (timeout...): the inventory-service releases a hold that nobody
    // confirms after the reservation window, so nothing can leak for long.
    console.error('[Saga] reserveStock transport failure:', error.message);
    await failOrder(orderId, {
      status: 'CANCELLED',
      subStatus: 'CANCELLED',
      reason: 'INVENTORY_UNAVAILABLE',
      step: 'RESERVE_STOCK',
      error: error.message,
    });
    return reply(503, INVENTORY_DOWN);
  }

  if (!reservation.success) {
    const code = reservation.error_code || 'RESERVE_FAILED';
    const outOfStock = code === 'OUT_OF_STOCK';
    await failOrder(orderId, {
      status: outOfStock ? 'OUT_OF_STOCK' : 'CANCELLED',
      subStatus: 'CANCELLED',
      reason: outOfStock ? `Out of stock: ${reservation.failed_sku_id}` : `Reserve failed: ${code}`,
      step: 'RESERVE_STOCK',
      error: reservation.message,
      payload: { failed_sku_id: reservation.failed_sku_id || null },
    });
    return reply(code === 'INTERNAL' ? 503 : 409, {
      success: false,
      code,
      message: reservation.message || 'Could not reserve stock.',
      failed_sku_id: reservation.failed_sku_id || null,
      order_code: orderCode,
    });
  }

  // The price must be the same one we put on the order (guards against a price change
  // happening between the snapshot and the reservation)
  const drift = (reservation.snapshots || []).find(
    (s) => Number(s.unit_price) !== Number(bySku.get(s.sku_id)?.unit_price)
  );
  if (drift) {
    await releaseQuietly(reservation.reservation_id, orderId, 'PRICE_CHANGED');
    await failOrder(orderId, {
      status: 'CANCELLED',
      subStatus: 'CANCELLED',
      reason: 'PRICE_CHANGED',
      step: 'RESERVE_STOCK',
      error: `Price of ${drift.sku_id} changed while ordering`,
    });
    return reply(409, {
      success: false,
      code: 'PRICE_CHANGED',
      message: 'A price changed while you were ordering. Please review your cart and try again.',
      failed_sku_id: drift.sku_id,
    });
  }

  /* ---- 3.5. RESERVE_VOUCHERS: Redis Lua + NeonDB lock (compensates stock on failure) ---- */
  let discountAmount = 0;
  let finalTotal = total;
  let reservedVoucherIds = [];
  let appliedVouchers = [];

  if (voucherCodes.length > 0) {
    let voucherRes;
    try {
      voucherRes = await reserveVouchersForOrder({ orderId, userId, packages, voucherCodes });
    } catch (error) {
      console.error('[Saga] reserveVouchersForOrder failed:', error.message);
      await releaseQuietly(reservation.reservation_id, orderId, 'VOUCHER_ERROR');
      await failOrder(orderId, {
        status: 'CANCELLED',
        subStatus: 'CANCELLED',
        reason: 'VOUCHER_ERROR',
        step: 'RESERVE_VOUCHERS',
        error: error.message,
      });
      return reply(500, { success: false, code: 'VOUCHER_ERROR', message: 'Could not apply vouchers. Please try again.' });
    }

    if (!voucherRes.ok) {
      await releaseQuietly(reservation.reservation_id, orderId, voucherRes.code);
      await failOrder(orderId, {
        status: 'CANCELLED',
        subStatus: 'CANCELLED',
        reason: voucherRes.message,
        step: 'RESERVE_VOUCHERS',
        error: voucherRes.message,
        payload: { code: voucherRes.code },
      });
      return reply(voucherRes.statusCode, {
        success: false,
        code: voucherRes.code,
        message: voucherRes.message,
        order_code: orderCode,
      });
    }

    discountAmount = voucherRes.totalDiscount;
    finalTotal = Math.max(0, total - discountAmount);
    reservedVoucherIds = voucherRes.voucherIds;
    appliedVouchers = voucherRes.applied;

    // Persist discounted totals onto parent & sub-orders before initiating payment
    await withTransaction(async (client) => {
      await client.query('UPDATE orders SET discount_amount = $2, total_amount = $3, updated_at = NOW() WHERE id = $1', [
        orderId,
        discountAmount,
        finalTotal,
      ]);
      for (const pkg of packages) {
        const subDiscount = voucherRes.packageDiscount.get(pkg.seller_id) || 0;
        const subTotal = Math.max(0, pkg.total - subDiscount);
        await client.query(
          'UPDATE sub_orders SET discount_amount = $2, total_amount = $3, updated_at = NOW() WHERE id = $1',
          [pkg.subOrderId, subDiscount, subTotal]
        );
      }
      await logSaga(client.query.bind(client), orderId, 'RESERVE_VOUCHERS', 'SUCCEEDED', {
        payload: { codes: appliedVouchers.map((a) => a.voucher.code), discount: discountAmount },
      });
    });
  }

  /* ---- 4. INIT_PAYMENT ---- */
  let session;
  try {
    session = await createPaymentSession(
      paymentMethod,
      { id: orderId, order_code: orderCode, total_amount: Math.round(finalTotal), currency: 'VND', reservation_expires_at: reservation.expires_at },
      { ipAddress }
    );
  } catch (error) {
    console.error('[Saga] createPaymentSession failed:', error.message);
    // Compensating transaction: give stock AND vouchers back
    await releaseQuietly(reservation.reservation_id, orderId, 'PAYMENT_INIT_FAILED');
    if (reservedVoucherIds.length > 0) {
      await withTransaction((client) => releaseVouchersInTx(client, orderId)).catch(() => {});
      await releaseVouchersRedis(orderId, reservedVoucherIds);
    }
    await failOrder(orderId, {
      status: 'PAYMENT_FAILED',
      subStatus: 'PAYMENT_FAILED',
      reason: 'PAYMENT_INIT_FAILED',
      step: 'INIT_PAYMENT',
      error: error.message,
    });
    return reply(502, {
      success: false,
      code: 'PAYMENT_INIT_FAILED',
      message: 'Could not start the payment. Your items were released, please try again.',
    });
  }

  await withTransaction(async (client) => {
    const run = client.query.bind(client);
    await client.query(
      `UPDATE orders
       SET status = 'AWAITING_PAYMENT', reservation_id = $2, reservation_expires_at = $3,
           payment_session_id = $4, payment_url = $5, updated_at = NOW()
       WHERE id = $1`,
      [orderId, reservation.reservation_id, reservation.expires_at, session.sessionId, session.url]
    );
    await logSaga(run, orderId, 'RESERVE_STOCK', 'SUCCEEDED', {
      payload: { reservation_id: reservation.reservation_id, expires_at: reservation.expires_at },
    });
    await logSaga(run, orderId, 'INIT_PAYMENT', 'SUCCEEDED', { payload: { method: paymentMethod } });
  });

  const order = await getOrderDetail(orderId, { userId });
  return reply(201, { success: true, order });
};

/* ------------------------------------------------------------------ */
/* Saga: payment result                                                */
/*   success -> CommitReservation, order PAID, sub-orders CONFIRMED    */
/*   failed  -> ReleaseReservation (compensation), PAYMENT_FAILED      */
/* ------------------------------------------------------------------ */

const lockOrder = (client, orderId, userId) =>
  client.query(`SELECT * FROM orders WHERE id = $1 ${userId ? 'AND user_id = $2' : ''} FOR UPDATE`, userId ? [orderId, userId] : [orderId]);

const orderNotFound = () => reply(404, { success: false, code: 'ORDER_NOT_FOUND', message: 'Order not found.' });

/**
 * Apply the outcome of a payment (mock buttons, Stripe webhook, VNPay return).
 * Idempotent: a repeated "success" for a paid order just returns the order.
 * Inventory failures (gRPC down) roll the transaction back and bubble up as
 * InventoryUnavailableError so the caller can answer 503 and the payment can be retried.
 */
export const handlePaymentResult = async ({ orderId, userId = null, outcome, payment = null }) => {
  if (!['success', 'failed'].includes(outcome)) {
    return reply(400, { success: false, code: 'INVALID_PAYMENT_OUTCOME' });
  }
  const result = await withTransaction(async (client) => {
    const run = client.query.bind(client);
    const found = await lockOrder(client, orderId, userId);
    if (found.rowCount === 0) return orderNotFound();
    const order = found.rows[0];

    if (order.status === 'PENDING') {
      return reply(503, { success: false, code: 'PAYMENT_NOT_READY' });
    }
    // Validate inside the order lock, for failures as well as successes.
    if (payment ? !matchesOrderPayment(order, payment) : order.payment_method !== 'mock') {
      return reply(400, { success: false, code: 'PAYMENT_MISMATCH' });
    }

    if (outcome === 'success' && !order.payment_received_at) {
      await run('UPDATE orders SET payment_received_at = NOW(), updated_at = NOW() WHERE id = $1', [orderId]);
    }

    const alreadyDone =
      Boolean(order.paid_at || order.payment_review_required) ||
      (outcome === 'failed' && ['PAYMENT_FAILED', 'EXPIRED', 'CANCELLED'].includes(order.status));
    if (alreadyDone) {
      return reply(200, { success: true, order: await getOrderDetail(orderId, { run }), replayed: true });
    }

    if (order.status !== 'AWAITING_PAYMENT') {
      if (outcome === 'success') {
        await run('UPDATE orders SET payment_review_required = TRUE, updated_at = NOW() WHERE id = $1', [orderId]);
        await logSaga(run, orderId, 'PAYMENT_RECONCILIATION', 'FAILED', {
          error: `Payment received for ${order.status} order; refund review required`,
        });
        return reply(200, { success: true, order: await getOrderDetail(orderId, { run }) });
      }
      return reply(409, {
        success: false,
        code: 'INVALID_ORDER_STATE',
        message: `This order is ${order.status} and can no longer be paid.`,
        status: order.status,
      });
    }

    if (outcome === 'success') {
      const commit = await inventory.commitReservation({ reservationId: order.reservation_id, orderId });

      if (!commit.success) {
        if (commit.error_code === 'INTERNAL') {
          throw new InventoryUnavailableError('Inventory could not commit the reservation.');
        }
        // The hold was lost (expired / released) before the money arrived: the order cannot be fulfilled
        const releasedVoucherIds = await releaseVouchersInTx(client, orderId);
        await logSaga(run, orderId, 'COMMIT_STOCK', 'FAILED', { error: commit.message });
        await transitionOrder(run, orderId, {
          status: 'EXPIRED',
          subStatus: 'EXPIRED',
          reason: 'Payment received after the reservation expired - refund required',
        });
        await run('UPDATE orders SET payment_review_required = TRUE, updated_at = NOW() WHERE id = $1', [orderId]);
        return {
          ...reply(200, { success: true, order: await getOrderDetail(orderId, { run }) }),
          releasedVoucherIds,
        };
      }

      const committedVoucherIds = await commitVouchersInTx(client, orderId);
      await transitionOrder(run, orderId, {
        status: 'PAID',
        subStatus: 'CONFIRMED',
        paid: true,
        note: 'Payment received',
      });
      await logSaga(run, orderId, 'COMMIT_STOCK', 'SUCCEEDED', { payload: { reservation_id: order.reservation_id } });

      return { ...reply(200, { success: true, order: await getOrderDetail(orderId, { run }) }), paid: true, committedVoucherIds };
    }

    // outcome === 'failed' -> compensating transaction
    const release = await inventory.releaseReservation({
      reservationId: order.reservation_id,
      orderId,
      reason: 'PAYMENT_FAILED',
      expired: false,
    });
    if (!release.success && release.error_code !== 'NOT_FOUND') {
      return reply(409, { success: false, code: 'RELEASE_FAILED', message: release.message });
    }

    const releasedVoucherIds = await releaseVouchersInTx(client, orderId);
    await transitionOrder(run, orderId, {
      status: 'PAYMENT_FAILED',
      subStatus: 'PAYMENT_FAILED',
      reason: 'Payment failed',
    });
    await logSaga(run, orderId, 'COMPENSATE_RELEASE_STOCK', 'COMPENSATED', { payload: { reason: 'PAYMENT_FAILED' } });

    return { ...reply(200, { success: true, order: await getOrderDetail(orderId, { run }) }), releasedVoucherIds };
  });

  if (result.committedVoucherIds?.length) await clearVoucherLocksRedis(orderId, result.committedVoucherIds);
  if (result.releasedVoucherIds?.length) await releaseVouchersRedis(orderId, result.releasedVoucherIds);
  if (result.paid) {
    const paidOrder = result.body?.order;
    publish('x.domain.events', 'order.paid', {
      orderId,
      orderCode: paidOrder?.order_code,
      userId: paidOrder?.user_id || userId,
      sellerIds: [...new Set((paidOrder?.sub_orders || []).map((s) => s.seller_id).filter(Boolean))],
    });
  }
  return { statusCode: result.statusCode, body: result.body };
};

/* ------------------------------------------------------------------ */
/* Cancel (customer) and expire (15 minutes elapsed)                   */
/* ------------------------------------------------------------------ */

/** Customer cancels an order that is still waiting for payment. */
export const cancelOrder = async ({ orderId, userId }) => {
  const result = await withTransaction(async (client) => {
    const run = client.query.bind(client);
    const found = await lockOrder(client, orderId, userId);
    if (found.rowCount === 0) return orderNotFound();
    const order = found.rows[0];

    if (order.status === 'CANCELLED') {
      return reply(200, { success: true, order: await getOrderDetail(orderId, { run }), replayed: true });
    }
    if (order.status !== 'AWAITING_PAYMENT') {
      return reply(409, {
        success: false,
        code: 'NOT_CANCELLABLE',
        message: `A ${order.status} order cannot be cancelled here.`,
        status: order.status,
      });
    }

    const release = await inventory.releaseReservation({
      reservationId: order.reservation_id,
      orderId,
      reason: 'CUSTOMER_CANCELLED',
      expired: false,
    });
    if (!release.success && release.error_code !== 'NOT_FOUND') {
      return reply(409, { success: false, code: 'RELEASE_FAILED', message: release.message });
    }

    const releasedVoucherIds = await releaseVouchersInTx(client, orderId);
    await transitionOrder(run, orderId, {
      status: 'CANCELLED',
      subStatus: 'CANCELLED',
      reason: 'Cancelled by customer',
      actorRole: 'customer',
      actorId: userId,
    });
    await logSaga(run, orderId, 'COMPENSATE_RELEASE_STOCK', 'COMPENSATED', { payload: { reason: 'CUSTOMER_CANCELLED' } });

    return { ...reply(200, { success: true, order: await getOrderDetail(orderId, { run }) }), releasedVoucherIds };
  });

  if (result.releasedVoucherIds?.length) await releaseVouchersRedis(orderId, result.releasedVoucherIds);
  return { statusCode: result.statusCode, body: result.body };
};

/**
 * Expire an unpaid order and return its stock & vouchers.
 * @param {{requireDue?: boolean}} options requireDue=true only expires orders whose window elapsed
 * @returns {Promise<boolean>} true when the order was expired by this call
 */
export const expireOrder = async (orderId, { requireDue = false } = {}) => {
  const outcome = await withTransaction(async (client) => {
    const run = client.query.bind(client);
    const found = await client.query(
      `SELECT * FROM orders
       WHERE id = $1 AND status = 'AWAITING_PAYMENT'
       ${requireDue ? 'AND reservation_expires_at <= NOW()' : ''}
       FOR UPDATE SKIP LOCKED`,
      [orderId]
    );
    if (found.rowCount === 0) return { expired: false };
    const order = found.rows[0];

    const release = await inventory.releaseReservation({
      reservationId: order.reservation_id,
      orderId,
      reason: 'EXPIRED',
      expired: true,
    });
    if (!release.success && release.error_code !== 'NOT_FOUND') {
      console.warn(`[Saga] Cannot expire order ${orderId}: ${release.message}`);
      return { expired: false };
    }

    const releasedVoucherIds = await releaseVouchersInTx(client, orderId);
    await transitionOrder(run, orderId, {
      status: 'EXPIRED',
      subStatus: 'EXPIRED',
      reason: 'Payment window expired',
    });
    await logSaga(run, orderId, 'COMPENSATE_RELEASE_STOCK', 'COMPENSATED', { payload: { reason: 'EXPIRED' } });
    return { expired: true, releasedVoucherIds };
  });

  if (outcome.releasedVoucherIds?.length) await releaseVouchersRedis(orderId, outcome.releasedVoucherIds);
  return outcome.expired;
};

/* ------------------------------------------------------------------ */
/* Sweepers                                                            */
/* ------------------------------------------------------------------ */

/** Orders still AWAITING_PAYMENT after their reservation window. */
export const findDueOrderIds = async (limit = 20) => {
  const result = await query(
    `SELECT id FROM orders
     WHERE status = 'AWAITING_PAYMENT' AND reservation_expires_at <= NOW()
     ORDER BY reservation_expires_at LIMIT $1`,
    [limit]
  );
  return result.rows.map((r) => r.id);
};

/** A crash in the middle of the saga can leave an order PENDING for ever: close those. */
export const cancelStalePendingOrders = async (olderThanMinutes = 3) => {
  const stale = await query(
    `SELECT id FROM orders
     WHERE status = 'PENDING' AND created_at < NOW() - make_interval(mins => $1) LIMIT 20`,
    [olderThanMinutes]
  );
  for (const row of stale.rows) {
    await failOrder(row.id, {
      status: 'CANCELLED',
      subStatus: 'CANCELLED',
      reason: 'SAGA_INTERRUPTED',
      step: 'SAGA_WATCHDOG',
      error: 'Order never left PENDING',
    });
  }
  return stale.rowCount;
};

export { InventoryUnavailableError };
