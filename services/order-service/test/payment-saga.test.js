import test, { describe, mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

describe('order payment saga', async () => {
let order;
let commits;
let releases;
let events;
let commitResult;
let unavailable;
const queries = [];
const run = async (sql, params = []) => {
  queries.push(sql);
  if (sql.startsWith('SELECT * FROM orders')) return { rowCount: order ? 1 : 0, rows: order ? [{ ...order }] : [] };
  if (sql.startsWith('SELECT id, status FROM sub_orders')) return { rows: [] };
  if (sql.includes('payment_received_at = NOW()')) order.payment_received_at = '2026-12-16';
  if (sql.includes('payment_review_required = TRUE')) order.payment_review_required = true;
  if (sql.includes('UPDATE orders SET status = $2')) { order.status = params[1]; if (sql.includes('paid_at = NOW()')) order.paid_at = '2026-12-16'; }
  return { rowCount: 1, rows: [] };
};
mock.module('../src/config/db.js', { namedExports: { query: run, withTransaction: async (fn) => {
  const before = structuredClone(order);
  try { return await fn({ query: run }); } catch (error) { order = before; throw error; }
} } });
class InventoryUnavailableError extends Error {}
mock.module('../src/config/inventoryClient.js', { namedExports: {
  InventoryUnavailableError,
  inventory: {
    commitReservation: async () => { commits++; if (unavailable) throw new InventoryUnavailableError('offline'); return commitResult; },
    releaseReservation: async () => { releases++; return { success: true }; },
  },
} });
mock.module('../src/config/rabbitmq.js', { namedExports: { publish: () => { events++; } } });
mock.module('../src/services/order.repo.js', { namedExports: { getOrderDetail: async () => ({ ...order }) } });
mock.module('../src/services/voucher.service.js', { namedExports: {
  reserveVouchersForOrder: async () => ({}), commitVouchersInTx: async () => [], releaseVouchersInTx: async () => [],
  releaseVouchersRedis: async () => {}, clearVoucherLocksRedis: async () => {},
} });
const { expireOrder, handlePaymentResult } = await import('../src/services/order.saga.js');
const payment = { method: 'qr', sessionId: 'qr_' + 'a'.repeat(32), amount: 150000, currency: 'vnd' };
beforeEach(() => {
  order = { id: 'order-1', status: 'AWAITING_PAYMENT', payment_method: 'qr', payment_session_id: 'qr_' + 'a'.repeat(32), total_amount: '150000.00', currency: 'VND', reservation_id: 'hold-1', reservation_expires_at: new Date(Date.now() + 60000) };
  commits = releases = events = 0;
  commitResult = { success: true };
  unavailable = false;
  queries.length = 0;
});
const pay = (outcome = 'success', details = payment) => handlePaymentResult({ orderId: 'order-1', outcome, payment: details });

test('QR fast-forward verifies the session before releasing stock and blocks later payment', async () => {
  const forward = details => expireOrder(order.id, { requireDue: false, payment: details });
  assert.equal(await forward({ ...payment, sessionId: 'qr_' + 'b'.repeat(32) }), false);
  assert.equal(await forward({ ...payment, amount: 1 }), false);
  assert.equal(releases, 0);
  assert.equal(await forward(payment), true);
  assert.equal(order.status, 'EXPIRED');
  assert.equal((await pay()).body.code, 'QR_SESSION_CLOSED');
  assert.equal(releases, 1);
  assert.equal(commits + events, 0);
});

test('duplicate success commits stock and emits order.paid once, even after fulfillment', async () => {
  assert.equal((await pay()).statusCode, 200);
  assert.equal(order.status, 'PAID');
  assert.ok(order.payment_received_at);
  assert.equal((await pay()).statusCode, 409);
  order.status = 'COMPLETED';
  assert.equal((await pay()).statusCode, 409);
  await pay('cancelled');
  assert.equal(order.status, 'COMPLETED');
  assert.equal(commits, 1);
  assert.equal(releases, 0);
  assert.equal(events, 1);
});
test('missing or mismatched QR sessions cannot change orders', async () => {
  for (const outcome of ['success', 'cancelled']) {
    assert.equal((await pay(outcome, { ...payment, sessionId: 'other' })).statusCode, 400);
    assert.equal((await pay(outcome, null)).statusCode, 400);
  }
  assert.equal(commits + releases, 0);
  assert.equal(order.payment_received_at, undefined);
});
test('QR responses cannot change a closed or timed-out order even after a concurrent scan', async () => {
  const qr = { ...payment, method: 'qr', sessionId: 'qr_' + 'a'.repeat(32) };
  Object.assign(order, { payment_method: 'qr', payment_session_id: qr.sessionId, reservation_expires_at: new Date(Date.now() - 1000) });
  assert.equal((await pay('success', qr)).body.code, 'QR_SESSION_CLOSED');
  order.reservation_expires_at = new Date(Date.now() + 60000);
  for (const status of ['CANCELLED', 'PAYMENT_FAILED', 'EXPIRED']) {
    order.status = status;
    assert.equal((await pay('success', qr)).statusCode, 409);
    assert.equal(order.payment_received_at, undefined);
  }
  order.status = 'AWAITING_PAYMENT';
  assert.equal((await pay('success', qr)).body.order.status, 'PAID');
  assert.equal((await pay('cancelled', qr)).statusCode, 409);
  assert.equal(commits, 1);
  assert.equal(releases, 0);
  assert.equal(events, 1);
});
test('QR cancellation releases stock once and prevents a later confirmation', async () => {
  assert.equal((await pay('failed')).statusCode, 400);
  const qr = { ...payment, method: 'qr', sessionId: 'qr_' + 'b'.repeat(32) };
  Object.assign(order, { payment_method: 'qr', payment_session_id: qr.sessionId, reservation_expires_at: new Date(Date.now() + 60000) });
  assert.equal((await pay('cancelled', qr)).body.order.status, 'CANCELLED');
  assert.equal((await pay('success', qr)).statusCode, 409);
  assert.equal(releases, 1);
  assert.equal(commits, 0);
  assert.equal(order.payment_received_at, undefined);
});
test('lost inventory hold expires the order without recording a payment', async () => {
  commitResult = { success: false, error_code: 'EXPIRED', message: 'Hold expired' };
  assert.equal((await pay()).statusCode, 200);
  assert.equal(order.status, 'EXPIRED');
  assert.equal(order.payment_received_at, undefined);
  assert.equal(events, 0);
});
test('inventory outage rolls back receipt and remains retryable', async () => {
  unavailable = true;
  await assert.rejects(pay(), InventoryUnavailableError);
  assert.equal(order.payment_received_at, undefined);
  assert.equal(order.status, 'AWAITING_PAYMENT');
  unavailable = false;
  assert.equal((await pay()).statusCode, 200);
  assert.equal(order.status, 'PAID');
});
test('session creation race asks provider to retry', async () => {
  order.status = 'PENDING';
  assert.equal((await pay()).statusCode, 503);
  assert.equal(commits + releases, 0);
});
test('inventory business-level INTERNAL errors are retryable, not treated as expiry', async () => {
  commitResult = { success: false, error_code: 'INTERNAL' };
  await assert.rejects(pay(), InventoryUnavailableError);
  assert.equal(order.status, 'AWAITING_PAYMENT');
  assert.equal(order.payment_received_at, undefined);
  assert.equal(order.payment_review_required, undefined);
});

});
