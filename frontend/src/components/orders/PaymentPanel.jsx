'use client';

import { useState } from 'react';
import Image from 'next/image';
import { orderApi } from '@/lib/servicesApi';
import { formatCountdown, formatVnd, getErrorMessage } from '@/lib/format';
import { useCountdown } from './orderUi';
import styles from './orders.module.css';

export default function PaymentPanel({ order, onChange }) {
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

  const cancel = () => {
    if (!window.confirm('Cancel this order and release the reserved items?')) return undefined;
    return run('cancel', () => orderApi.post(`/api/orders/${order.id}/cancel`));
  };

  return (
    <div>
      <p className={styles.hint}>Time left to confirm payment</p>
      <div className={`${styles.countdown} ${late ? styles.countdownLate : ''}`} role="timer" aria-live="off">
        {formatCountdown(remaining)}
      </div>
      {late && (
        <div className={`${styles.notice} ${styles.noticeInfo}`}>
          Your reservation has expired.
        </div>
      )}

      {error && <div className={`${styles.notice} ${styles.noticeError}`} role="alert">{error}</div>}

      {!late && !busy && (
        order.payment_method === 'qr' && order.payment_qr ? (
          <div className={styles.qrPayment}>
            <h3>QR payment</h3>
            <strong>{formatVnd(order.total_amount)}</strong>
            <Image src={order.payment_qr} width={256} height={256} unoptimized
              alt={`Payment QR code for order ${order.order_code}`} />
            <p>Scan the QR code with your phone camera to review the order and confirm or cancel payment.</p>
          </div>
        ) : <p>This order has no active payment link. Cancel it and place a new order.</p>
      )}

      <div className={styles.btnRow}>
        <button type="button" className={`${styles.btn} ${styles.btnDanger}`} disabled={!!busy} onClick={cancel}>
          {busy === 'cancel' ? 'Cancelling…' : 'Cancel order'}
        </button>
      </div>
    </div>
  );
}
