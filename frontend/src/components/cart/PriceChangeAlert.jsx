'use client';

import { useCart } from '@/context/CartContext';
import { formatPrice } from '@/lib/format';
import styles from '@/components/shop.module.css';

// alert.type: PRICE_CHANGED, OUT_OF_STOCK, INSUFFICIENT_STOCK
export default function PriceChangeAlert({ alert }) {
  const { acceptPriceChanges } = useCart();

  let message = '';
  if (alert.type === 'PRICE_CHANGED') {
    message = `Giá của sản phẩm ${alert.name} trong giỏ hàng đã thay đổi từ ${formatPrice(alert.oldPrice)} thành ${formatPrice(alert.newPrice)}`;
  } else if (alert.type === 'OUT_OF_STOCK') {
    message = `Sản phẩm ${alert.name} đã hết hàng`;
  } else {
    message = `Sản phẩm ${alert.name} chỉ còn ${alert.available} cái`;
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
