'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { orderApi } from '@/lib/servicesApi';
import { formatVnd, getErrorMessage } from '@/lib/format';
import PageShell from '@/components/orders/PageShell';
import { StatusBadge } from '@/components/orders/orderUi';
import styles from '@/components/orders/orders.module.css';

export default function OrdersPage() {
  const { user, loading: authLoading } = useAuth();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (authLoading || !user) return;
    let cancelled = false;
    orderApi
      .get('/api/orders/my')
      .then(({ data }) => {
        if (!cancelled) setOrders(data.orders || []);
      })
      .catch((err) => {
        if (!cancelled) setError(getErrorMessage(err, 'Unable to load your orders.'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authLoading, user]);

  return (
    <PageShell active="orders" breadcrumb="Your orders" title="Your orders">
      {authLoading || loading ? (
        <p className="muted" role="status">Loading your orders…</p>
      ) : !user ? (
        <Link className="text-link" href="/signin?redirect=/orders">Sign in to continue →</Link>
      ) : error ? (
        <div className={`${styles.notice} ${styles.noticeError}`} role="alert">{error}</div>
      ) : orders.length === 0 ? (
        <section className={styles.card}>
          <p className={styles.empty}>You have not placed any orders yet.</p>
          <Link className={`${styles.btn} ${styles.btnPrimary}`} href="/checkout" style={{ marginTop: 14 }}>
            Start shopping →
          </Link>
        </section>
      ) : (
        <div className={styles.stack}>
          {orders.map((order) => (
            <Link key={order.id} href={`/orders/${order.id}`} className={styles.orderCard}>
              <div className={styles.orderTop}>
                <div>
                  <div className={styles.code}>{order.order_code}</div>
                  <p className={styles.hint}>
                    {new Date(order.created_at).toLocaleString()} · {order.sub_orders.length} package
                    {order.sub_orders.length > 1 ? 's' : ''}
                  </p>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <StatusBadge status={order.status} />
                  <div className={styles.price} style={{ marginTop: 6 }}>{formatVnd(order.total_amount)}</div>
                </div>
              </div>
              <p className={styles.hint} style={{ marginTop: 10 }}>
                {order.sub_orders
                  .flatMap((s) => s.items.map((i) => `${i.product_title} × ${i.quantity}`))
                  .join(' · ')}
              </p>
            </Link>
          ))}
        </div>
      )}
    </PageShell>
  );
}
