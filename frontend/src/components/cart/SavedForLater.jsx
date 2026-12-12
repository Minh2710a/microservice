'use client';

import { useCart } from '@/context/CartContext';
import { formatPrice } from '@/lib/format';
import styles from '@/components/shop.module.css';

export default function SavedForLater({ items }) {
  const { moveToCart, removeSavedItem } = useCart();

  if (!items || items.length === 0) return null;

  return (
    <section className={styles.section}>
      <h2>Saved for later</h2>
      <div className={`panel ${styles.list}`}>
        {items.map((item) => (
          <div key={item.sku} className={styles.row}>
            <div>
              <h3>{item.name}</h3>
              <div className={styles.actions}>
                <button className={styles.link} onClick={() => moveToCart(item.sku)}>
                  Move to cart
                </button>
                <button className={styles.link} onClick={() => removeSavedItem(item.sku)}>
                  Delete
                </button>
              </div>
            </div>
            <span className={styles.price}>{formatPrice(item.price)}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
