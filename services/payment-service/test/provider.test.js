import test, { describe, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { availablePaymentMethods, isPaymentMethodAvailable, createPaymentSession } from '../src/providers/index.js';
import { createStripeSession, refundStripeSession, verifyStripeWebhook, interpretStripeEvent } from '../src/providers/stripe.js';
import { createVnpayUrl, verifyVnpayQuery } from '../src/providers/vnpay.js';
import { processStripeEvent, processVnpayNotification } from '../src/services/callbacks.js';

describe('payment providers', async () => {
const originalEnv = { ...process.env };
const originalFetch = globalThis.fetch;
afterEach(() => { process.env = { ...originalEnv }; globalThis.fetch = originalFetch; });
const id = 'b7ec8c47-313e-43ce-b431-61626b4baaa1';
const order = { id, order_code: 'AMZ-20261216-ABC123', payment_method: 'stripe', payment_session_id: 'cs_test_1', total_amount: '150000.00', currency: 'VND' };
const payment = { method: 'stripe', sessionId: 'cs_test_1', amount: 150000, currency: 'vnd' };
const session = { id: 'cs_test_1', metadata: { order_id: id }, amount_total: 150000, currency: 'vnd', payment_status: 'paid' };
const stripeSignature = (body, timestamp = Math.floor(Date.now() / 1000)) =>
  `t=${timestamp},v1=${createHmac('sha256', process.env.STRIPE_WEBHOOK_SECRET).update(`${timestamp}.${body}`).digest('hex')}`;
const vnpParams = (overrides = {}) => {
  process.env.VNPAY_TMN_CODE = 'TEST123';
  process.env.VNPAY_HASH_SECRET = 'test-secret';
  const params = { vnp_TmnCode: 'TEST123', vnp_TxnRef: 'AMZ20261216ABC123', vnp_Amount: '15000000', vnp_ResponseCode: '00', vnp_TransactionStatus: '00', ...overrides };
  const canonical = Object.keys(params).sort().map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(params[key]).replace(/%20/g, '+')}`).join('&');
  return { ...params, vnp_SecureHash: createHmac('sha512', process.env.VNPAY_HASH_SECRET).update(canonical).digest('hex') };
};

test('production never offers mock and Stripe requires webhook configuration', async () => {
  process.env.NODE_ENV = 'production';
  process.env.STRIPE_SECRET_KEY = 'sk_test_dummy';
  delete process.env.STRIPE_WEBHOOK_SECRET;
  delete process.env.VNPAY_TMN_CODE;
  assert.deepEqual(availablePaymentMethods(), []);
  assert.equal(isPaymentMethodAvailable('constructor'), false);
  assert.equal(isPaymentMethodAvailable('__proto__'), false);
  await assert.rejects(createPaymentSession('mock', order), /unavailable/);
  process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test';
  assert.deepEqual(availablePaymentMethods(), ['stripe']);
});

test('Stripe session uses the server total, stable idempotency key and pending return', async () => {
  process.env.STRIPE_SECRET_KEY = 'sk_test_dummy';
  let request;
  globalThis.fetch = async (url, options) => { request = { url, ...options }; return { ok: true, json: async () => ({ id: session.id, url: 'https://checkout.stripe.com/test' }) }; };
  assert.equal((await createStripeSession(order)).sessionId, session.id);
  assert.equal(request.body.get('line_items[0][price_data][unit_amount]'), '150000');
  assert.equal(request.body.get('line_items[0][price_data][currency]'), 'vnd');
  assert.equal(request.body.get('payment_method_types[0]'), 'card');
  assert.match(request.body.get('success_url'), /payment=pending$/);
  assert.equal(request.headers['Idempotency-Key'], `checkout_${id}`);
  assert.ok(request.signal instanceof AbortSignal);
  globalThis.fetch = async () => ({ ok: false, status: 503, json: async () => ({}) });
  await assert.rejects(createStripeSession(order), /Stripe error/);
});

test('Stripe signatures reject forgery, stale and nonnumeric timestamps; accept rotated keys', () => {
  process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test';
  const body = JSON.stringify({ type: 'checkout.session.completed', data: { object: session } });
  const header = stripeSignature(body);
  assert.equal(verifyStripeWebhook(body, `${header},v1=bad`).type, 'checkout.session.completed');
  assert.throws(() => verifyStripeWebhook(`${body} `, header), /signature/);
  assert.throws(() => verifyStripeWebhook(body, stripeSignature(body, 1)), /tolerance/);
  assert.throws(() => verifyStripeWebhook(body, stripeSignature(body, 'NaN')), /Malformed/);
  assert.throws(() => verifyStripeWebhook(body, [header]), /Missing/);
});

test('Stripe paid events carry session binding; unpaid and unrelated events do nothing', async () => {
  let received;
  await processStripeEvent({ type: 'checkout.session.completed', data: { object: session } }, {
    handlePaymentResult: async (input) => { received = input; return { statusCode: 200 }; },
  });
  assert.deepEqual(received, { orderId: id, outcome: 'success', payment });
  assert.equal(interpretStripeEvent({ type: 'checkout.session.completed', data: { object: { ...session, payment_status: 'unpaid' } } }), null);
  assert.equal(interpretStripeEvent({ type: 'invoice.paid', data: { object: session } }), null);
  assert.equal(interpretStripeEvent({ type: 'checkout.session.expired', data: { object: session } }).outcome, 'failed');
});

test('VNPay URL encodes VND x100 and reservation expiry', () => {
  vnpParams();
  process.env.PAYMENT_PUBLIC_URL = 'http://localhost:4009';
  const result = createVnpayUrl({ ...order, reservation_expires_at: '2026-12-16T00:15:00Z' });
  const url = new URL(result.url);
  assert.equal(url.searchParams.get('vnp_Amount'), '15000000');
  assert.equal(url.searchParams.get('vnp_ExpireDate'), '20261216071500');
  assert.equal(url.searchParams.get('vnp_ReturnUrl'), 'http://localhost:4009/api/payments/vnpay/return');
  assert.equal(result.sessionId, 'AMZ20261216ABC123');
  assert.equal(url.searchParams.get('vnp_SecureHash').length, 128);
});

test('VNPay rejects tampering, duplicate query values, malformed amounts and foreign merchant', () => {
  const valid = vnpParams();
  assert.equal(verifyVnpayQuery(valid).success, true);
  assert.equal(verifyVnpayQuery({ ...valid, vnp_Amount: '100' }).valid, false);
  assert.equal(verifyVnpayQuery({ ...valid, vnp_TxnRef: [valid.vnp_TxnRef] }).valid, false);
  for (const overrides of [{ vnp_Amount: 'NaN' }, { vnp_Amount: '10001' }, { vnp_TmnCode: 'OTHER' }, { vnp_TransactionStatus: '' }]) {
    assert.equal(verifyVnpayQuery(vnpParams(overrides)).valid, false);
  }
  assert.equal(verifyVnpayQuery(vnpParams({ vnp_ResponseCode: '24' })).success, false);
  delete process.env.VNPAY_HASH_SECRET;
  assert.equal(verifyVnpayQuery(valid).valid, false);
});

test('VNPay browser return never mutates; IPN acknowledges only durable success', async () => {
  const params = vnpParams();
  let mutations = 0;
  let statusCode = 200;
  let replayed = false;
  const dependencies = {
    findOrder: async (method, sessionId) => { assert.equal(method, 'vnpay'); assert.equal(sessionId, 'AMZ20261216ABC123'); return order; },
    handlePaymentResult: async () => { mutations++; return { statusCode, body: { replayed } }; },
  };
  assert.equal((await processVnpayNotification(params, { ...dependencies, readOnly: true })).outcome, 'pending');
  assert.equal(mutations, 0);
  assert.equal((await processVnpayNotification(params, dependencies)).code, '00');
  replayed = true;
  assert.equal((await processVnpayNotification(params, dependencies)).code, '02');
  statusCode = 409;
  assert.equal((await processVnpayNotification(params, dependencies)).code, '99');
  const before = mutations;
  assert.equal((await processVnpayNotification(vnpParams({ vnp_Amount: '100' }), dependencies)).code, '04');
  assert.equal(mutations, before);
});

test('Stripe refund forwards the stable operation key and uses bounded requests', async () => {
  process.env.STRIPE_SECRET_KEY = 'sk_test_dummy';
  process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test';
  let refundRequest;
  globalThis.fetch = async (url, options) => {
    assert.ok(options.signal instanceof AbortSignal);
    if (url.endsWith('/checkout/sessions/cs_test_1')) {
      return { ok: true, json: async () => ({ payment_intent: 'pi_test_1' }) };
    }
    assert.equal(url, 'https://api.stripe.com/v1/refunds');
    refundRequest = options;
    return { ok: true, json: async () => ({ id: 're_test_1', status: 'succeeded' }) };
  };
  const refund = await refundStripeSession({ sessionId: 'cs_test_1', amount: 10000, idempotencyKey: `return_${id}` });
  assert.equal(refund.status, 'REFUNDED');
  assert.equal(refundRequest.headers['Idempotency-Key'], `return_${id}`);
  assert.equal(refundRequest.body.get('payment_intent'), 'pi_test_1');
  assert.equal(refundRequest.body.get('amount'), '10000');
});


});
