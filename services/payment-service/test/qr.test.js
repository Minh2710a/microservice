import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';

test('QR payment only acts on a valid, open session after explicit confirmation', async (t) => {
  const env = { ...process.env };
  t.after(() => { process.env = env; });
  process.env.NODE_ENV = 'production';
  const order = {
    id: 'cf10649d-8c7d-4285-94df-b232d760a1ab', order_code: 'AMZ-TEST-1',
    total_amount: '420000.00', currency: 'VND', status: 'AWAITING_PAYMENT',
    reservation_expires_at: new Date(Date.now() + 60000), shipping_address: 'PRIVATE',
    buyer_name: 'Alex <Smith>', shipping_fee: 30000, discount_amount: 10000,
    items: [{ title: 'A & B', quantity: 2, line_total: 400000, variant: '<script>' }],
  };
  const session = { sessionId: 'qr_' + 'b'.repeat(32) };
  let applied = 0;
  const orders = {
    findOrder: async (method, id) => method === 'qr' && id === session.sessionId ? order : null,
    handlePaymentResult: async (result) => {
      assert.deepEqual(result, {
        orderId: order.id, outcome: 'success',
        payment: { method: 'qr', sessionId: session.sessionId, amount: 420000, currency: 'VND' },
      });
      applied++;
      order.status = 'PAID';
      return { statusCode: 200, body: { success: true, order } };
    },
  };
  const server = createApp({ orders, publicOnly: true }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => server.close());
  process.env.PAYMENT_PUBLIC_URL = 'http://127.0.0.1:' + server.address().port;
  const url = process.env.PAYMENT_PUBLIC_URL + '/amazon-clone/checkout/payment/' + session.sessionId;
  assert.equal((await fetch(process.env.PAYMENT_PUBLIC_URL + '/internal/payments/config')).status, 404);
  assert.equal((await fetch(process.env.PAYMENT_PUBLIC_URL + '/api/payments/qr/' + session.sessionId)).status, 404);
  const submit = outcome => fetch(url, { method: 'POST', body: new URLSearchParams({ outcome, amount: '1' }) });
  assert.equal((await fetch(url.replace(session.sessionId, 'mock_' + order.id))).status, 404);
  assert.equal((await fetch(url.replace(session.sessionId, 'qr_' + '0'.repeat(32)))).status, 404);
  const page = await (await fetch(url + '?outcome=success')).text();
  assert.match(page, /Amazon Clone Checkout/);
  assert.match(page, /Confirm payment/);
  assert.match(page, /Cancel payment/);
  assert.match(page, /Alex &lt;Smith&gt;/);
  assert.match(page, /A &amp; B/);
  assert.match(page, /420,000 VND/);
  assert.doesNotMatch(page, /<script>|demo|mock|VNPay|Stripe/);
  assert.doesNotMatch(page, /PRIVATE/);
  assert.equal((await submit('invalid')).status, 400);
  order.reservation_expires_at = new Date(0);
  assert.equal((await submit('success')).status, 410);
  order.reservation_expires_at = new Date(Date.now() + 60000);
  assert.equal(applied, 0);
  assert.match(await (await submit('success')).text(), /Payment confirmed/);
  assert.doesNotMatch(await (await submit('cancelled')).text(), /<form|PRIVATE/);
  assert.equal(applied, 1);
  order.reservation_expires_at = new Date(0);
  assert.equal((await fetch(url)).status, 410);
});
