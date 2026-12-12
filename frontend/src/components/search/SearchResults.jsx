'use client';

import { useCart } from '@/context/CartContext';
import { formatPrice } from '@/lib/format';
import styles from '@/components/shop.module.css';

export default function SearchResults({ products }) {
  const { addItem } = useCart();

  if (products.length === 0) return <p>No results.</p>;

  return (
    <div className={styles.grid}>
      {products.map((p) => (
        <div key={p.sku} className={`panel ${styles.card}`}>
          <b>{p.name}</b>
          <span className={styles.muted}>
            {p.brand} · RAM {p.ram}
          </span>
          <span className={styles.price}>{formatPrice(p.price)}</span>
          <button className="button primary" onClick={() => addItem(p)}>
            Add to cart
          </button>
        </div>
      ))}
    </div>
  );
}
