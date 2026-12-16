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
const { handlePaymentResult } = await import('../src/services/order.saga.js');
const payment = { method: 'stripe', sessionId: 'cs_1', amount: 150000, currency: 'vnd' };
beforeEach(() => {
  order = { id: 'order-1', status: 'AWAITING_PAYMENT', payment_method: 'stripe', payment_session_id: 'cs_1', total_amount: '150000.00', currency: 'VND', reservation_id: 'hold-1' };
  commits = releases = events = 0;
  commitResult = { success: true };
  unavailable = false;
  queries.length = 0;
});
const pay = (outcome = 'success', details = payment) => handlePaymentResult({ orderId: 'order-1', outcome, payment: details });

test('duplicate success commits stock and emits order.paid once, even after fulfillment', async () => {
  assert.equal((await pay()).statusCode, 200);
  assert.equal(order.status, 'PAID');
  assert.ok(order.payment_received_at);
  assert.equal((await pay()).body.replayed, true);
  order.status = 'COMPLETED';
  assert.equal((await pay()).body.replayed, true);
  await pay('failed');
  assert.equal(order.status, 'COMPLETED');
  assert.equal(commits, 1);
  assert.equal(releases, 0);
  assert.equal(events, 1);
});
test('mismatched callbacks and mock calls cannot change real orders', async () => {
  for (const outcome of ['success', 'failed']) {
    assert.equal((await pay(outcome, { ...payment, sessionId: 'other' })).statusCode, 400);
    assert.equal((await pay(outcome, null)).statusCode, 400);
  }
  assert.equal(commits + releases, 0);
  assert.equal(order.payment_received_at, undefined);
});
test('failure releases stock exactly once', async () => {
  await pay('failed');
  assert.equal(order.status, 'PAYMENT_FAILED');
  assert.equal((await pay('failed')).body.replayed, true);
  assert.equal(releases, 1);
  assert.equal(events, 0);
});
test('late successful payment is retained for refund review without reviving an order', async () => {
  for (const status of ['EXPIRED', 'CANCELLED', 'PAYMENT_FAILED']) {
    order.status = status;
    order.payment_review_required = false;
    const result = await pay();
    assert.equal(result.statusCode, 200);
    assert.equal(order.status, status);
    assert.equal(order.payment_review_required, true);
    assert.equal((await pay()).body.replayed, true);
  }
  assert.equal(commits + releases + events, 0);
});
test('payment arriving after inventory expiry is acknowledged with a durable review flag', async () => {
  commitResult = { success: false, error_code: 'EXPIRED', message: 'Hold expired' };
  assert.equal((await pay()).statusCode, 200);
  assert.equal(order.status, 'EXPIRED');
  assert.equal(order.payment_review_required, true);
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
