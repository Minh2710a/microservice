'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useCart } from '@/context/CartContext';
import { formatVnd } from '@/lib/format';
import orderStyles from '@/components/orders/orders.module.css';

export default function SearchResults({ products }) {
  const { addItem } = useCart();
  const [addingSku, setAddingSku] = useState(null);
  const [addedSku, setAddedSku] = useState(null);

  if (products.length === 0) return <p className={orderStyles.hint}>No recommendations yet.</p>;

  const handleAdd = async (p) => {
    setAddingSku(p.sku);
    const ok = await addItem(p, 1);
    setAddingSku(null);
    if (ok) {
      setAddedSku(p.sku);
      setTimeout(() => setAddedSku((cur) => (cur === p.sku ? null : cur)), 1500);
    }
  };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 14, marginTop: 12 }}>
      {products.map((p) => (
        <article
          key={p.sku}
          className={orderStyles.card}
          style={{ padding: 14, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}
        >
          <div>
            {p.thumbnailUrl && (
              <Link
                href={`/products/${p.spuId || p.productId || p.sku}`}
                style={{ display: 'block', aspectRatio: '4 / 3', borderRadius: 12, overflow: 'hidden', marginBottom: 10 }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={p.thumbnailUrl}
                  alt={p.name}
                  loading="lazy"
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
              </Link>
            )}
            <strong style={{ fontSize: 14, display: 'block', color: '#0f172a' }}>
              <Link href={`/products/${p.spuId || p.productId || p.sku}`} style={{ color: 'inherit' }}>
                {p.name}
              </Link>
            </strong>
            <span className={orderStyles.hint}>
              {[p.brand, p.ram ? `RAM ${p.ram}` : p.variant].filter(Boolean).join(' · ')}
            </span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <strong style={{ fontSize: 15, color: '#0f172a' }}>{formatVnd(p.price)}</strong>
            <button
              type="button"
              className={`${orderStyles.btn} ${orderStyles.btnPrimary}`}
              style={{ padding: '7px 12px', fontSize: 12 }}
              disabled={addingSku === p.sku}
              onClick={() => handleAdd(p)}
            >
              {addingSku === p.sku ? 'Adding…' : addedSku === p.sku ? 'Added ✓' : '+ Add to cart'}
            </button>
          </div>
        </article>
      ))}
    </div>
  );
}
