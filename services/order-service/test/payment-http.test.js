import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createApp } from '../../payment-service/src/app.js';
import { createPaymentInternalRouter } from '../src/routes/payment.internal.js';
import { getPaymentConfig, createPaymentSession, refundPayment, PaymentUnavailableError } from '../src/config/paymentClient.js';
import { matchesOrderPayment } from '../src/services/paymentValidation.js';

const listen = (app) => new Promise((resolve) => {
  const server = app.listen(0, '127.0.0.1', () => resolve(server));
});
const close = (server) => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); });
const origin = (server) => `http://127.0.0.1:${server.address().port}`;

test('order and payment services communicate over authenticated HTTP', async (t) => {
  const savedEnv = { ...process.env };
  process.env.PAYMENT_INTERNAL_API_KEY = 'integration-test-secret-at-least-32-characters';
  process.env.NODE_ENV = 'production';
  process.env.ENABLE_DEMO_ENDPOINTS = 'false';
  t.after(() => { process.env = savedEnv; });
  const saved = {
    id: 'b7ec8c47-313e-43ce-b431-61626b4baaa1', order_code: 'AMZ-20261216-ABC123',
    payment_method: 'qr', total_amount: 150000, currency: 'VND', status: 'AWAITING_PAYMENT',
    reservation_expires_at: new Date(Date.now() + 60000).toISOString(),
  };
  let applied = 0;
  let expirations = 0;
  const orderApp = express();
  orderApp.use(express.json());
  orderApp.use('/internal/payments', createPaymentInternalRouter({
    query: async (sql, params) => {
      assert.match(sql, /payment_method = \$1 AND payment_session_id = \$2/);
      const found = params[0] === 'qr' && params[1] === saved.payment_session_id;
      return { rowCount: Number(found), rows: found ? [saved] : [] };
    },
    expireOrder: async (orderId, { requireDue, payment }) => {
      assert.equal(orderId, saved.id);
      assert.equal(requireDue, false);
      assert.ok(matchesOrderPayment(saved, payment));
      expirations++;
      saved.status = 'EXPIRED';
      return true;
    },
    handlePaymentResult: async ({ orderId, outcome, payment }) => {
      if (orderId !== saved.id || !matchesOrderPayment(saved, payment)) return { statusCode: 400, body: { code: 'PAYMENT_MISMATCH' } };
      applied++;
      saved.status = outcome === 'success' ? 'PAID' : 'CANCELLED';
      return { statusCode: 200, body: { success: true } };
    },
  }));
  const orderServer = await listen(orderApp);
  const paymentServer = await listen(createApp());
  t.after(async () => {
    if (orderServer.listening) await close(orderServer);
    if (paymentServer.listening) await close(paymentServer);
  });
  process.env.ORDER_SERVICE_URL = origin(orderServer);
  process.env.PAYMENT_PUBLIC_URL = process.env.PAYMENT_SERVICE_URL = origin(paymentServer);
  const headers = { 'Content-Type': 'application/json', 'X-Payment-Internal-Key': process.env.PAYMENT_INTERNAL_API_KEY };
  const post = (base, path, input) => fetch(base + '/internal/payments/' + path, { method: 'POST', headers, body: JSON.stringify(input) });
  await t.test('both internal APIs reject missing or incorrect keys', async () => {
    for (const base of [origin(orderServer), origin(paymentServer)]) {
      for (const key of ['', 'wrong-secret']) {
        assert.equal((await fetch(base + '/internal/payments/config', { headers: { 'X-Payment-Internal-Key': key } })).status, 401);
      }
    }
    delete process.env.PAYMENT_INTERNAL_API_KEY;
    await assert.rejects(getPaymentConfig(), PaymentUnavailableError);
    process.env.PAYMENT_INTERNAL_API_KEY = headers['X-Payment-Internal-Key'];
  });
  await t.test('checkout offers only QR even in production', async () => {
    assert.deepEqual(await getPaymentConfig(), { payment_methods: ['qr'] });
    for (const method of ['mock', 'stripe', 'vnpay', 'cod', 'constructor']) {
      assert.equal((await post(origin(paymentServer), 'sessions', { method, order: saved })).status, 400);
    }
    for (const fields of [{ total_amount: -1 }, { currency: 'USD' }, { reservation_expires_at: '2000-01-01' }]) {
      assert.equal((await post(origin(paymentServer), 'sessions', { method: 'qr', order: { ...saved, ...fields } })).status, 400);
    }
    for (const path of ['/api/payments/webhooks/stripe', '/internal/payments/mock', '/api/payments/vnpay/ipn']) {
      assert.equal((await fetch(origin(paymentServer) + path, { method: path.endsWith('ipn') ? 'GET' : 'POST', headers })).status, 404);
    }
  });
  const first = await createPaymentSession('qr', saved);
  saved.payment_session_id = first.sessionId;
  const payment = { method: 'qr', sessionId: first.sessionId, amount: saved.total_amount, currency: 'VND' };
  await t.test('sessions are opaque, distinct and linked to a single order', async () => {
    assert.match(first.sessionId, /^qr_[a-zA-Z0-9_-]{32}$/);
    assert.equal(first.url, origin(paymentServer) + '/amazon-clone/checkout/payment/' + first.sessionId);
    const other = await createPaymentSession('qr', saved);
    assert.notEqual(first.sessionId, other.sessionId);
    assert.equal((await fetch(other.url)).status, 404);
    assert.equal((await fetch(first.url)).status, 200);
    assert.equal(applied, 0);
  });
  await t.test('invalid payment bindings and outcomes cannot change orders', async () => {
    const valid = { orderId: saved.id, outcome: 'success', payment };
    for (const fields of [{ payment: null }, { payment: { ...payment, amount: 10 } }, { outcome: 'failed' }, { payment: { ...payment, method: 'mock' } }]) {
      assert.equal((await post(origin(orderServer), 'results', { ...valid, ...fields })).status, 400);
    }
    assert.equal(applied, 0);
  });
  const submit = outcome => fetch(first.url, { method: 'POST', body: new URLSearchParams({ outcome }) });
  await t.test('Forward 15m is unavailable in production and when demos are disabled', async () => {
    for (const [mode, enabled] of [['production', 'true'], ['development', 'false']]) {
      process.env.NODE_ENV = mode;
      process.env.ENABLE_DEMO_ENDPOINTS = enabled;
      assert.doesNotMatch(await (await fetch(first.url)).text(), /Forward 15m/);
      assert.equal((await submit('expired')).status, 400);
      const response = await post(origin(orderServer), 'results', { orderId: saved.id, outcome: 'expired', payment });
      assert.equal(response.status, 400);
    }
    assert.equal(expirations, 0);
    assert.equal(applied, 0);
  });
  await t.test('cancellation passes through both services and closes the session', async () => {
    assert.match(await (await submit('cancelled')).text(), /Payment cancelled/);
    assert.match(await (await submit('success')).text(), /Payment cancelled/);
    assert.equal(applied, 1);
  });
  await t.test('scanning a demo QR offers three actions and Forward 15m closes the session once', async () => {
    process.env.NODE_ENV = 'development';
    process.env.ENABLE_DEMO_ENDPOINTS = 'true';
    saved.status = 'AWAITING_PAYMENT';
    const session = await createPaymentSession('qr', saved);
    saved.payment_session_id = session.sessionId;
    const page = await (await fetch(session.url)).text();
    assert.deepEqual([...page.matchAll(/<button[^>]*>([^<]+)<\/button>/g)].map(match => match[1]),
      ['Confirm payment', 'Cancel payment', 'Forward 15m']);
    assert.equal(expirations, 0);
    for (const outcome of ['expired', 'success', 'cancelled', 'expired']) {
      const response = await fetch(session.url, { method: 'POST', body: new URLSearchParams({ outcome }) });
      const result = await response.text();
      assert.match(result, /Payment link expired/);
      assert.doesNotMatch(result, /<button/);
    }
    assert.equal(expirations, 1);
    assert.equal(applied, 1);
  });
  const refund = { ...payment, idempotencyKey: 'return_12345' };
  await t.test('repeated adjustments have a stable reference', async () => {
    const original = await refundPayment(refund);
    assert.equal(original.status, 'REFUNDED');
    assert.deepEqual(await refundPayment(refund), original);
  });
  await t.test('service outages do not report successful payments or refunds', async () => {
    await close(orderServer);
    assert.equal((await submit('success')).status, 503);
    await close(paymentServer);
    await assert.rejects(getPaymentConfig(), PaymentUnavailableError);
    assert.equal((await refundPayment(refund)).status, 'REFUND_PENDING');
  });
});
