'use client';

import { useCart } from '@/context/CartContext';
import { formatPrice } from '@/lib/format';
import styles from '@/components/shop.module.css';

export default function CartItem({ item }) {
  const { updateItemQty, removeItem, saveForLater } = useCart();

  return (
    <div className={styles.row}>
      <div>
        <h3>{item.name}</h3>
        <div className={styles.actions}>
          <div className={styles.qty}>
            <button onClick={() => updateItemQty(item.sku, item.qty - 1)} disabled={item.qty <= 1}>
              -
            </button>
            <span>{item.qty}</span>
            <button onClick={() => updateItemQty(item.sku, item.qty + 1)}>+</button>
          </div>
          <button className={styles.link} onClick={() => removeItem(item.sku)}>
            Delete
          </button>
          <button className={styles.link} onClick={() => saveForLater(item.sku)}>
            Save for later
          </button>
        </div>
      </div>
      <span className={styles.price}>{formatPrice(item.price)}</span>
    </div>
  );
}
