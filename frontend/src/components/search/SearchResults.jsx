'use client';

import { useState } from 'react';
import { useCart } from '@/context/CartContext';
import { formatPrice } from '@/lib/format';
import styles from '@/components/shop.module.css';

export default function SearchResults({ products }) {
  const { addItem } = useCart();
  const [addingSku, setAddingSku] = useState(null);
  const [addedSku, setAddedSku] = useState(null);

  if (products.length === 0) return <p>No results.</p>;

  const handleAdd = async (p) => {
    setAddingSku(p.sku);
    const ok = await addItem(p);
    setAddingSku(null);
    if (ok) {
      setAddedSku(p.sku);
      setTimeout(() => setAddedSku((cur) => (cur === p.sku ? null : cur)), 1500);
    }
  };

  return (
    <div className={styles.grid}>
      {products.map((p) => (
        <div key={p.sku} className={`panel ${styles.card}`}>
          <b>{p.name}</b>
          <span className={styles.muted}>
            {p.brand} · RAM {p.ram}
          </span>
          <span className={styles.price}>{formatPrice(p.price)}</span>
          <button className="button primary" disabled={addingSku === p.sku} onClick={() => handleAdd(p)}>
            {addingSku === p.sku ? 'Adding...' : addedSku === p.sku ? 'Added ✓' : 'Add to cart'}
          </button>
        </div>
      ))}
    </div>
  );
}
