'use client';

import { useState } from 'react';
import { orderApi } from '@/lib/servicesApi';
import { formatCountdown, getErrorMessage } from '@/lib/format';
import { useCountdown } from './orderUi';
import styles from './orders.module.css';

/**
 * Payment panel of an order that is AWAITING_PAYMENT:
 *  - the 15 minute reservation countdown
 *  - Stripe / VNPay: redirect button
 *  - Mock payment: Success / Fail / Fast-forward-expiry buttons (demo of the Saga)
 *  - Cancel
 * `onChange(order)` receives the updated order after every action.
 */
export default function PaymentPanel({ order, demoEnabled, onChange }) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const remaining = useCountdown(order.reservation_expires_at);
  const late = remaining <= 0;

  const run = async (name, request) => {
    setBusy(name);
    setError('');
    try {
      const { data } = await request();
      onChange(data.order);
    } catch (err) {
      setError(getErrorMessage(err));
      // The server may have moved the order on (e.g. expired): show its real state
      try {
        const { data } = await orderApi.get(`/api/orders/${order.id}`);
        onChange(data.order);
      } catch {
        /* keep the error above */
      }
    } finally {
      setBusy('');
    }
  };

  const pay = (outcome) => run(outcome, () => orderApi.post(`/api/orders/${order.id}/pay`, { outcome }));
  const cancel = () => {
    if (!window.confirm('Cancel this order and release the reserved items?')) return undefined;
    return run('cancel', () => orderApi.post(`/api/orders/${order.id}/cancel`));
  };
  const expire = () => run('expire', () => orderApi.post(`/api/orders/${order.id}/demo/expire`));

  return (
    <div>
      <p className={styles.hint}>Your items are reserved for you for</p>
      <div className={`${styles.countdown} ${late ? styles.countdownLate : ''}`} role="timer" aria-live="off">
        {formatCountdown(remaining)}
      </div>
      {late && (
        <div className={`${styles.notice} ${styles.noticeInfo}`}>
          The reservation window has ended. The order is being expired automatically.
        </div>
      )}

      {error && <div className={`${styles.notice} ${styles.noticeError}`} role="alert">{error}</div>}

      {order.payment_url && !late && !busy && (
        <a className={`${styles.btn} ${styles.btnPrimary} ${styles.btnFull}`} href={order.payment_url}>
          Pay with {order.payment_method === 'stripe' ? 'Stripe' : 'VNPay'} →
        </a>
      )}

      {order.payment_method === 'mock' && demoEnabled && (
        <div className={styles.btnRow}>
          <button type="button" className={`${styles.btn} ${styles.btnPrimary}`} disabled={!!busy || late} onClick={() => pay('success')}>
            {busy === 'success' ? 'Paying…' : 'Mock: payment succeeded'}
          </button>
          <button type="button" className={`${styles.btn} ${styles.btnDanger}`} disabled={!!busy} onClick={() => pay('failed')}>
            {busy === 'failed' ? 'Failing…' : 'Mock: card declined'}
          </button>
          <button type="button" className={styles.btn} disabled={!!busy} onClick={expire}>
            {busy === 'expire' ? 'Expiring…' : 'Mock: fast-forward 15 min'}
          </button>
        </div>
      )}

      <div className={styles.btnRow}>
        <button type="button" className={`${styles.btn} ${styles.btnDanger}`} disabled={!!busy} onClick={cancel}>
          {busy === 'cancel' ? 'Cancelling…' : 'Cancel order'}
        </button>
      </div>
    </div>
  );
}
