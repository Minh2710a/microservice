import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import express from 'express';
import { createApp } from '../../payment-service/src/app.js';
import { createPaymentInternalRouter } from '../src/routes/payment.internal.js';
import { getPaymentConfig, createPaymentSession, simulatePayment, refundPayment, PaymentUnavailableError } from '../src/config/paymentClient.js';
import { matchesOrderPayment } from '../src/services/paymentValidation.js';

const listen = (app) => new Promise((resolve) => {
  const server = app.listen(0, '127.0.0.1', () => resolve(server));
});
const close = (server) => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); });
const origin = (server) => `http://127.0.0.1:${server.address().port}`;

test('order and payment services communicate over authenticated HTTP', async (t) => {
  const savedEnv = { ...process.env };
  process.env.PAYMENT_INTERNAL_API_KEY = 'integration-test-secret-at-least-32-characters';
  process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test';
  process.env.NODE_ENV = 'development';
  process.env.ENABLE_DEMO_ENDPOINTS = 'true';
  process.env.VNPAY_TMN_CODE = 'TEST123';
  process.env.VNPAY_HASH_SECRET = 'vnpay-test-secret';
  delete process.env.STRIPE_SECRET_KEY;
  t.after(() => { process.env = savedEnv; });
  const id = 'b7ec8c47-313e-43ce-b431-61626b4baaa1';
  let saved = { id, order_code: 'AMZ-20261216-ABC123', payment_method: 'mock', payment_session_id: `mock_${id}`, total_amount: 150000, currency: 'VND' };
  let applied = 0;
  let providerCalls = 0;
  let lastRefund;
  const orderApp = express();
  orderApp.use(express.json());
  orderApp.use('/internal/payments', createPaymentInternalRouter({
    query: async (sql, params) => {
      assert.match(sql, /payment_method = \$1 AND payment_session_id = \$2/);
      return params[0] === saved.payment_method && params[1] === saved.payment_session_id
        ? { rowCount: 1, rows: [{ id, total_amount: saved.total_amount, currency: saved.currency }] }
        : { rowCount: 0, rows: [] };
    },
    handlePaymentResult: async ({ orderId, outcome, payment }) => {
      if (orderId !== id || !matchesOrderPayment(saved, payment)) return { statusCode: 400, body: { code: 'PAYMENT_MISMATCH' } };
      applied++;
      return { statusCode: 200, body: { success: true, order: { ...saved, status: outcome === 'success' ? 'PAID' : 'PAYMENT_FAILED' } } };
    },
  }));
  const orderServer = await listen(orderApp);
  let orderClosed = false;
  t.after(async () => { if (!orderClosed) await close(orderServer); });
  process.env.ORDER_SERVICE_URL = origin(orderServer);
  const provider = {
    availablePaymentMethods: () => ['mock', 'stripe', 'vnpay'],
    mockEnabled: () => process.env.NODE_ENV !== 'production',
    isPaymentMethodAvailable: (method) => ['mock', 'stripe', 'vnpay'].includes(method),
    createPaymentSession: async (method, order) => {
      providerCalls++;
      return { sessionId: `${method}_${order.id}`, url: null };
    },
    refundPayment: async (input) => { lastRefund = input; return { status: 'REFUNDED', refundId: 'refund-1', amount: input.amount }; },
  };
  const paymentServer = await listen(createApp({ provider }));
  let paymentClosed = false;
  t.after(async () => { if (!paymentClosed) await close(paymentServer); });
  process.env.PAYMENT_SERVICE_URL = origin(paymentServer);
  const headers = { 'Content-Type': 'application/json', 'X-Payment-Internal-Key': process.env.PAYMENT_INTERNAL_API_KEY };
  const signed = (event) => {
    const body = JSON.stringify(event);
    const timestamp = Math.floor(Date.now() / 1000);
    const hash = createHmac('sha256', process.env.STRIPE_WEBHOOK_SECRET).update(`${timestamp}.${body}`).digest('hex');
    return { method: 'POST', headers: { 'Content-Type': 'application/json', 'Stripe-Signature': `t=${timestamp},v1=${hash}` }, body };
  };
  const stripeEvent = () => ({ type: 'checkout.session.completed', data: { object: {
    id: saved.payment_session_id, metadata: { order_id: id }, currency: 'vnd', amount_total: 150000, payment_status: 'paid',
  } } });
  const vnpQuery = () => {
    const params = { vnp_Amount: '15000000', vnp_ResponseCode: '00', vnp_TmnCode: 'TEST123', vnp_TransactionStatus: '00', vnp_TxnRef: saved.payment_session_id };
    const query = new URLSearchParams(Object.entries(params).sort(([a], [b]) => a.localeCompare(b))).toString();
    return `${query}&vnp_SecureHash=${createHmac('sha512', process.env.VNPAY_HASH_SECRET).update(query).digest('hex')}`;
  };

  await t.test('both internal APIs reject missing and incorrect shared secrets', async () => {
    for (const base of [process.env.ORDER_SERVICE_URL, process.env.PAYMENT_SERVICE_URL]) {
      for (const key of ['', 'wrong-secret']) {
        const response = await fetch(`${base}/internal/payments/config`, { headers: { 'X-Payment-Internal-Key': key } });
        assert.equal(response.status, 401);
      }
    }
    const secret = process.env.PAYMENT_INTERNAL_API_KEY;
    delete process.env.PAYMENT_INTERNAL_API_KEY;
    assert.equal((await fetch(`${process.env.PAYMENT_SERVICE_URL}/internal/payments/config`)).status, 503);
    await assert.rejects(getPaymentConfig(), PaymentUnavailableError);
    process.env.PAYMENT_INTERNAL_API_KEY = secret;
    assert.equal(applied + providerCalls, 0);
  });
  await t.test('session creation and mock payment travel through the service boundary', async () => {
    assert.deepEqual((await getPaymentConfig()).payment_methods, ['mock', 'stripe', 'vnpay']);
    const session = await createPaymentSession('mock', saved);
    assert.equal(session.sessionId, saved.payment_session_id);
    assert.equal(providerCalls, 1);
    const result = await simulatePayment(saved, 'success');
    assert.equal(result.body.order.status, 'PAID');
    assert.equal(applied, 1);
    assert.equal((await simulatePayment({ ...saved, total_amount: 1 }, 'success')).statusCode, 400);
    assert.equal(applied, 1);
  });
  await t.test('session requests reject invalid methods and totals before provider calls', async () => {
    for (const body of [{ method: 'constructor', order: saved }, { method: 'mock', order: { ...saved, total_amount: -1 } }]) {
      const response = await fetch(`${process.env.PAYMENT_SERVICE_URL}/internal/payments/sessions`, { method: 'POST', headers, body: JSON.stringify(body) });
      assert.equal(response.status, 400);
    }
    assert.equal(providerCalls, 1);
  });
  await t.test('production disables mock processing even through internal APIs', async () => {
    process.env.NODE_ENV = 'production';
    assert.equal((await simulatePayment(saved, 'success')).statusCode, 404);
    const response = await fetch(`${process.env.ORDER_SERVICE_URL}/internal/payments/results`, {
      method: 'POST', headers, body: JSON.stringify({ orderId: id, outcome: 'success', payment: { method: 'mock', sessionId: saved.payment_session_id, amount: 150000, currency: 'VND' } }),
    });
    assert.equal(response.status, 400);
    process.env.NODE_ENV = 'development';
  });
  await t.test('internal result validation rejects missing bindings and unknown outcomes', async () => {
    const before = applied;
    for (const body of [{ orderId: id, outcome: 'success' }, { orderId: id, outcome: 'approved', payment: { method: 'mock' } }]) {
      const response = await fetch(`${process.env.ORDER_SERVICE_URL}/internal/payments/results`, {
        method: 'POST', headers, body: JSON.stringify(body),
      });
      assert.equal(response.status, 400);
    }
    assert.equal(applied, before);
  });
  await t.test('refund requests preserve a stable idempotency key', async () => {
    const result = await refundPayment({ method: 'mock', sessionId: saved.payment_session_id, amount: 10000, idempotencyKey: `return_${id}` });
    assert.equal(result.status, 'REFUNDED');
    assert.equal(lastRefund.idempotencyKey, `return_${id}`);
  });
  await t.test('Stripe raw-body webhook verifies signature and forwards the bound result', async () => {
    saved = { ...saved, payment_method: 'stripe', payment_session_id: 'cs_test_1' };
    const url = `${process.env.PAYMENT_SERVICE_URL}/api/payments/webhooks/stripe`;
    const before = applied;
    const forged = signed(stripeEvent());
    forged.body += ' ';
    assert.equal((await fetch(url, forged)).status, 400);
    assert.equal(applied, before);
    assert.equal((await fetch(url, signed(stripeEvent()))).status, 200);
    assert.equal(applied, before + 1);
    const wrongSession = stripeEvent();
    wrongSession.data.object.id = 'cs_other';
    assert.equal((await fetch(url, signed(wrongSession))).status, 200);
    assert.equal(applied, before + 1);
  });
  await t.test('VNPay return only redirects; IPN forwards payment after order lookup', async () => {
    saved = { ...saved, payment_method: 'vnpay', payment_session_id: 'AMZ20261216ABC123' };
    const before = applied;
    const result = await fetch(`${process.env.PAYMENT_SERVICE_URL}/api/payments/vnpay/return?${vnpQuery()}`, { redirect: 'manual' });
    assert.equal(result.status, 302);
    assert.match(result.headers.get('location'), /payment=pending$/);
    assert.equal(applied, before);
    const ipn = await fetch(`${process.env.PAYMENT_SERVICE_URL}/api/payments/vnpay/ipn?${vnpQuery()}`);
    assert.equal((await ipn.json()).RspCode, '00');
    assert.equal(applied, before + 1);
  });
  await t.test('order outage requests provider retries; payment outage keeps refunds pending', async () => {
    await close(orderServer);
    orderClosed = true;
    const ipn = await fetch(`${process.env.PAYMENT_SERVICE_URL}/api/payments/vnpay/ipn?${vnpQuery()}`);
    assert.equal((await ipn.json()).RspCode, '99');
    assert.equal((await fetch(`${process.env.PAYMENT_SERVICE_URL}/api/payments/webhooks/stripe`, signed(stripeEvent()))).status, 503);
    await close(paymentServer);
    paymentClosed = true;
    await assert.rejects(getPaymentConfig(), PaymentUnavailableError);
    assert.equal((await refundPayment({ method: 'stripe', sessionId: 'cs_test_1', amount: 10000, idempotencyKey: `return_${id}` })).status, 'REFUND_PENDING');
  });
});
