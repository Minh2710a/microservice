'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/context/CartContext';
import { inventoryApi, notificationApi } from '@/lib/servicesApi';
import { formatVnd, getErrorMessage } from '@/lib/format';
import PageShell from '@/components/orders/PageShell';
import ReviewsSection from '@/components/reviews/ReviewsSection';
import QuestionsSection from '@/components/reviews/QuestionsSection';
import orderStyles from '@/components/orders/orders.module.css';
import styles from '@/components/reviews/reviews.module.css';

function ProductDetail() {
  const { spuId } = useParams();
  const { user } = useAuth();
  const { qtyBySku, addItem } = useCart();
  const [variants, setVariants] = useState(null);
  const [watchedSkus, setWatchedSkus] = useState(new Set());
  const [busySku, setBusySku] = useState('');
  const [watchNotice, setWatchNotice] = useState('');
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

  const loadWatches = useCallback(async () => {
    if (!user) return;
    try {
      const { data } = await notificationApi.get('/api/notifications/watches');
      const waiting = (data.watches || []).filter((w) => w.status === 'WAITING').map((w) => w.sku_id);
      setWatchedSkus(new Set(waiting));
    } catch {
      /* notification-service optional */
    }
  }, [user]);

  useEffect(() => {
    loadWatches();
  }, [loadWatches]);

  const toggleWatch = async (v) => {
    setBusySku(v.sku_id);
    setWatchNotice('');
    try {
      if (watchedSkus.has(v.sku_id)) {
        await notificationApi.delete(`/api/notifications/watches/${v.sku_id}`);
        setWatchedSkus((prev) => {
          const next = new Set(prev);
          next.delete(v.sku_id);
          return next;
        });
      } else {
        await notificationApi.post('/api/notifications/watches', {
          sku_id: v.sku_id,
          spu_id: v.spu_id,
          product_title: v.product_title,
          variant_label: v.variant_label,
        });
        setWatchedSkus((prev) => new Set(prev).add(v.sku_id));
        setWatchNotice(`We will notify you immediately when ${v.product_title} (${v.variant_label}) is back in stock.`);
      }
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to update stock alert. Is notification-service running?'));
    } finally {
      setBusySku('');
    }
  };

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
            {watchNotice && <div className={`${orderStyles.notice} ${orderStyles.noticeSuccess}`} role="status">{watchNotice}</div>}
            {variants.map((v) => {
              const soldOut = v.available_stock <= 0;
              const watching = watchedSkus.has(v.sku_id);
              return (
                <div key={v.sku_id} className={styles.variant}>
                  <span>{v.variant_label}</span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <strong>{formatVnd(v.unit_price)}</strong>
                    {' · '}
                    {soldOut ? <strong style={{ color: '#a12622' }}>Sold out</strong> : `${v.available_stock} in stock`}
                    {soldOut ? (
                      <button
                        type="button"
                        className={orderStyles.btn}
                        style={{ padding: '6px 14px', fontSize: 12, opacity: 0.45, cursor: 'not-allowed' }}
                        disabled
                      >
                        Out of stock
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={`${orderStyles.btn} ${orderStyles.btnPrimary}`}
                        style={{ padding: '6px 14px', fontSize: 12 }}
                        disabled={(qtyBySku[v.sku_id] || 0) >= Math.min(10, v.available_stock)}
                        onClick={() => addItem(v, 1)}
                      >
                        {qtyBySku[v.sku_id] ? `+ Add (${qtyBySku[v.sku_id]} in cart)` : 'Add to cart'}
                      </button>
                    )}
                    {soldOut && user && (
                      <button
                        type="button"
                        className={`${orderStyles.btn} ${watching ? orderStyles.btnPrimary : ''}`}
                        style={{ padding: '5px 10px', fontSize: 12 }}
                        disabled={busySku === v.sku_id}
                        onClick={() => toggleWatch(v)}
                      >
                        {watching ? '✓ Watching (cancel)' : '🔔 Notify me when back in stock'}
                      </button>
                    )}
                  </span>
                </div>
              );
            })}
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
