import test from 'node:test';
import assert from 'node:assert/strict';
import { getOrderDetail } from '../src/services/order.repo.js';

test('only active buyer order details contain a QR image, never a plain payment URL', async () => {
  const row = {
    id: 'order-1', payment_method: 'qr', status: 'AWAITING_PAYMENT',
    reservation_expires_at: new Date(Date.now() + 60000),
    payment_url: 'https://checkout.example/amazon-clone/checkout/payment/qr_' + 'a'.repeat(32),
  };
  const run = async sql => sql.startsWith('SELECT * FROM orders')
    ? { rowCount: 1, rows: [row] } : { rowCount: 0, rows: [] };
  const read = () => getOrderDetail(row.id, { userId: 'buyer-1', run });
  const open = await read();
  assert.match(open.payment_qr, /^data:image\/png;base64,iVBOR/);
  assert.equal(JSON.stringify(open).includes(row.payment_url), false);
  assert.equal((await getOrderDetail(row.id, { run })).payment_qr, undefined);
  for (const status of ['PAID', 'CANCELLED', 'EXPIRED']) {
    row.status = status;
    assert.equal((await read()).payment_qr, undefined);
  }
  row.status = 'AWAITING_PAYMENT';
  row.reservation_expires_at = new Date(0);
  assert.equal((await read()).payment_qr, undefined);
});
