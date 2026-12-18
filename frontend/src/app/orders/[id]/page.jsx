'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { orderApi } from '@/lib/servicesApi';
import { getErrorMessage } from '@/lib/format';
import { paymentBanner } from '@/lib/paymentStatus';
import PageShell from '@/components/orders/PageShell';
import OrderView from '@/components/orders/OrderView';
import PaymentPanel from '@/components/orders/PaymentPanel';
import styles from '@/components/orders/orders.module.css';

function OrderDetail() {
  const { id } = useParams();
  const { user, loading: authLoading } = useAuth();

  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [revision, setRevision] = useState(0);
  const load = useCallback(() => setRevision(value => value + 1), []);

  useEffect(() => {
    if (authLoading || !user) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer;
    orderApi.get(`/api/orders/${id}`, { signal })
      .then(({ data }) => {
        if (signal.aborted) return;
        setOrder(data.order);
        setError('');
        // Wait for each request to finish so slow responses cannot overwrite a newer result.
        if (data.order.status === 'AWAITING_PAYMENT') timer = setTimeout(load, 3000);
      })
      .catch(err => {
        if (signal.aborted) return;
        setError(err.response?.status === 404 ? 'Order not found.' : getErrorMessage(err, 'Unable to load this order.'));
        if (!err.response || err.response.status >= 500) timer = setTimeout(load, 3000);
      })
      .finally(() => { if (!signal.aborted) setLoading(false); });
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [id, authLoading, user, revision, load]);

  const banner = paymentBanner(order);

  return (
    <PageShell active="orders" breadcrumb={<><Link href="/orders">Your orders</Link> <span>/</span> {order?.order_code || 'Order'}</>} title="Order details">
      {authLoading || (user && loading) ? (
        <p className="muted" role="status">Loading order…</p>
      ) : !user ? (
        <Link className="text-link" href="/signin?redirect=/orders">Sign in to continue →</Link>
      ) : error ? (
        <div className={`${styles.notice} ${styles.noticeError}`} role="alert">{error}</div>
      ) : (
        <div className={styles.grid}>
          <div>
            {banner && <div className={`${styles.notice} ${styles[banner[0]]}`} role="status">{banner[1]}</div>}
            <OrderView order={order} onUpdated={load} />
          </div>
          {order.status === 'AWAITING_PAYMENT' && (
            <section className={styles.card}>
              <div className={styles.cardHeader}>
                <h2>Complete your payment</h2>
              </div>
              <PaymentPanel order={order} onChange={next => { setOrder(next); load(); }} />
            </section>
          )}
        </div>
      )}
    </PageShell>
  );
}

export default function OrderDetailPage() {
  return (
    <Suspense fallback={<p className="muted" role="status">Loading order…</p>}>
      <OrderDetail />
    </Suspense>
  );
}
