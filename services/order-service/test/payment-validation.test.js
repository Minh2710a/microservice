import test from 'node:test';
import assert from 'node:assert/strict';
import { matchesOrderPayment } from '../src/services/paymentValidation.js';
import { paymentBanner } from '../../../frontend/src/lib/paymentStatus.js';

test('payment binding rejects another provider, session, currency or amount', () => {
  const order = { payment_method: 'qr', payment_session_id: 'qr_' + 'a'.repeat(32), total_amount: '150000.00', currency: 'VND' };
  const payment = { method: 'qr', sessionId: 'qr_' + 'a'.repeat(32), amount: 150000, currency: 'vnd' };
  assert.equal(matchesOrderPayment(order, payment), true);
  for (const change of [{ method: 'mock' }, { sessionId: 'other' }, { amount: 1 }, { amount: '150000' }, { amount: NaN }, { currency: 'usd' }]) {
    assert.equal(matchesOrderPayment(order, { ...payment, ...change }), false);
  }
});

test('UI trusts persisted state instead of return URL success or failure', () => {
  assert.equal(paymentBanner({ status: 'AWAITING_PAYMENT' }, 'success'), null);
  assert.equal(paymentBanner({ status: 'PAID', paid_at: '2026-12-16' }, 'failed')[0], 'noticeSuccess');
  assert.match(paymentBanner({ payment_review_required: true }, 'success')[1], /refund review/);
  assert.equal(paymentBanner({ status: 'PAYMENT_FAILED' }, 'success')[0], 'noticeError');
});
