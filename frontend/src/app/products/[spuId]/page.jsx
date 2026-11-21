'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { inventoryApi } from '@/lib/servicesApi';
import { formatVnd, getErrorMessage } from '@/lib/format';
import PageShell from '@/components/orders/PageShell';
import ReviewsSection from '@/components/reviews/ReviewsSection';
import QuestionsSection from '@/components/reviews/QuestionsSection';
import orderStyles from '@/components/orders/orders.module.css';
import styles from '@/components/reviews/reviews.module.css';

function ProductDetail() {
  const { spuId } = useParams();
  const [variants, setVariants] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    inventoryApi
      .get('/api/inventory/skus')
      .then(({ data }) => {
        if (!cancelled) setVariants((data.skus || []).filter((s) => s.spu_id === spuId));
      })
      .catch((err) => {
        if (!cancelled) setError(getErrorMessage(err, 'Unable to load the product.'));
      });
    return () => {
      cancelled = true;
    };
  }, [spuId]);

  const first = variants?.[0];

  return (
    <PageShell breadcrumb={first?.product_title || 'Product'} title={first?.product_title || 'Product'}>
      {error ? (
        <div className={`${orderStyles.notice} ${orderStyles.noticeError}`} role="alert">{error}</div>
      ) : !variants ? (
        <p className="muted" role="status">Loading product…</p>
      ) : variants.length === 0 ? (
        <p className={orderStyles.empty}>This product does not exist.</p>
      ) : (
        <div className={orderStyles.stack}>
          <section className={orderStyles.card}>
            <div className={styles.hero}>
              <div>
                <p className={orderStyles.hint}>Sold by {[...new Set(variants.map((v) => v.seller_name))].join(', ')}</p>
              </div>
              <Link className={`${orderStyles.btn} ${orderStyles.btnPrimary}`} href="/checkout">Buy in checkout →</Link>
            </div>
            {variants.map((v) => (
              <div key={v.sku_id} className={styles.variant}>
                <span>{v.variant_label}</span>
                <span>
                  <strong>{formatVnd(v.unit_price)}</strong>
                  {' · '}
                  {v.available_stock > 0 ? `${v.available_stock} in stock` : 'Sold out'}
                </span>
              </div>
            ))}
          </section>

          <ReviewsSection spuId={spuId} />
          <QuestionsSection spuId={spuId} />
        </div>
      )}
    </PageShell>
  );
}

export default function ProductPage() {
  return (
    <Suspense fallback={<p className="muted" role="status">Loading product…</p>}>
      <ProductDetail />
    </Suspense>
  );
}
