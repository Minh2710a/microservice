'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useCart } from '@/context/CartContext';
import { formatVnd } from '@/lib/format';
import styles from '@/components/shop.module.css';

export default function SearchResults({ products }) {
  const { addItem } = useCart();
  const [addingSku, setAddingSku] = useState(null);
  const [addedSku, setAddedSku] = useState(null);
  const [failedImages, setFailedImages] = useState({});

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
      {products.map((p) => {
        const displayTitle = p.title || p.name;
        const subtitle = p.variantLabel || (p.ram ? `${p.brand} · RAM ${p.ram}` : p.brand);
        const detailHref = p.spuId ? `/products/${p.spuId}` : null;
        const hasImage = Boolean(p.imageUrl) && !failedImages[p.sku];

        const thumbContent = hasImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={p.imageUrl}
            alt={displayTitle}
            loading="lazy"
            className={styles.thumbImg}
            onError={() => setFailedImages((prev) => ({ ...prev, [p.sku]: true }))}
          />
        ) : (
          <div className={styles.thumbPlaceholder} aria-hidden="true">
            🛍️
          </div>
        );

        return (
          <article key={p.sku} className={`panel ${styles.card}`}>
            <div>
              {detailHref ? (
                <Link href={detailHref} className={styles.thumb}>
                  {thumbContent}
                </Link>
              ) : (
                <div className={styles.thumb}>{thumbContent}</div>
              )}

              {(p.category || p.isFlashSale) && (
                <div className={styles.badgeRow}>
                  {p.category && <span className={styles.badgePill}>{p.category}</span>}
                  {p.isFlashSale && <span className={styles.flashBadge}>⚡ Flash Sale</span>}
                </div>
              )}

              <b className={styles.cardTitle}>
                {detailHref ? (
                  <Link href={detailHref} className={styles.titleLink}>
                    {displayTitle}
                  </Link>
                ) : (
                  displayTitle
                )}
              </b>
              {subtitle && <div className={styles.muted}>{subtitle}</div>}
              {p.sellerName && <div className={styles.muted}>Sold by {p.sellerName}</div>}
            </div>

            <div className={styles.cardFooter}>
              <span className={styles.price}>{formatVnd(p.price)}</span>
              <div className={styles.cardActions}>
                <button
                  className="button primary"
                  style={{ flex: 1 }}
                  disabled={addingSku === p.sku}
                  onClick={() => handleAdd(p)}
                >
                  {addingSku === p.sku ? 'Adding...' : addedSku === p.sku ? 'Added ✓' : 'Add to cart'}
                </button>
                {detailHref && (
                  <Link href={detailHref} className="button secondary">
                    Details
                  </Link>
                )}
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
