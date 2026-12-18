'use client';

import { useCart } from '@/context/CartContext';
import { formatPrice } from '@/lib/format';
import styles from '@/components/shop.module.css';

// alert.type: PRICE_CHANGED, OUT_OF_STOCK, INSUFFICIENT_STOCK
export default function PriceChangeAlert({ alert }) {
  const { acceptPriceChanges } = useCart();

  let message = '';
  if (alert.type === 'PRICE_CHANGED') {
    message = `The price of ${alert.name} changed from ${formatPrice(alert.oldPrice)} to ${formatPrice(alert.newPrice)}.`;
  } else if (alert.type === 'OUT_OF_STOCK') {
    message = `${alert.name} is out of stock.`;
  } else {
    message = `Only ${alert.available} left in stock for ${alert.name}.`;
  }

  return (
    <div role="alert" className={styles.alert}>
      <span>{message}</span>
      {alert.type === 'PRICE_CHANGED' && (
        <button className="button secondary" onClick={acceptPriceChanges}>
          Accept
        </button>
      )}
    </div>
  );
}
