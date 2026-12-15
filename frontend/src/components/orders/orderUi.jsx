'use client';

import { useEffect, useState } from 'react';
import styles from './orders.module.css';

const STATUS_STYLE = {
  PENDING: styles.amber,
  AWAITING_PAYMENT: styles.amber,
  PAID: styles.green,
  CONFIRMED: styles.green,
  PARTIALLY_SHIPPED: styles.blue,
  PACKING: styles.blue,
  SHIPPING: styles.blue,
  COMPLETED: styles.green,
  DELIVERED: styles.green,
  PAYMENT_FAILED: styles.red,
  EXPIRED: styles.red,
  OUT_OF_STOCK: styles.red,
  CANCELLED: styles.red,
};

const STATUS_LABEL = {
  AWAITING_PAYMENT: 'Awaiting payment',
  PAYMENT_FAILED: 'Payment failed',
  OUT_OF_STOCK: 'Out of stock',
  PARTIALLY_SHIPPED: 'Partially shipped',
};

export const statusLabel = (status) =>
  STATUS_LABEL[status] || status.charAt(0) + status.slice(1).toLowerCase();

export function StatusBadge({ status }) {
  return <span className={`${styles.badge} ${STATUS_STYLE[status] || ''}`}>{statusLabel(status)}</span>;
}

const FLOW = ['PENDING', 'CONFIRMED', 'PACKING', 'SHIPPING', 'DELIVERED'];
const FAILED = ['CANCELLED', 'PAYMENT_FAILED', 'EXPIRED'];

/** Tracking stepper of one sub-order: Pending -> Confirmed -> Packing -> Shipping -> Delivered. */
export function SubOrderStepper({ status }) {
  if (FAILED.includes(status)) {
    return (
      <div className={styles.stepper} aria-label={`Status ${status}`}>
        <div className={`${styles.step} ${styles.stepBad} ${styles.stepCurrent}`}>{statusLabel(status)}</div>
      </div>
    );
  }
  const currentIndex = FLOW.indexOf(status);
  return (
    <div className={styles.stepper} aria-label={`Status ${status}`}>
      {FLOW.map((step, index) => (
        <div
          key={step}
          className={`${styles.step} ${index <= currentIndex ? styles.stepDone : ''} ${
            index === currentIndex ? styles.stepCurrent : ''
          }`}
        >
          {statusLabel(step)}
        </div>
      ))}
    </div>
  );
}

/** Milliseconds left until `isoDate` (ticks every second, 0 when there is no date). */
export function useCountdown(isoDate) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!isoDate) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [isoDate]);

  return isoDate ? new Date(isoDate).getTime() - now : 0;
}
