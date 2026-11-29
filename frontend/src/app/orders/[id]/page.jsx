'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { orderApi } from '@/lib/servicesApi';
import { getErrorMessage } from '@/lib/format';
import PageShell from '@/components/orders/PageShell';
import OrderView from '@/components/orders/OrderView';
import PaymentPanel from '@/components/orders/PaymentPanel';
import styles from '@/components/orders/orders.module.css';

const PAYMENT_BANNER = {
  success: ['noticeSuccess', 'Payment received. We are confirming your order.'],
  failed: ['noticeError', 'The payment did not go through.'],
  cancelled: ['noticeInfo', 'You left the payment page. Your items stay reserved until the timer ends.'],
  invalid: ['noticeError', 'We could not verify the payment response.'],
  error: ['noticeError', 'Something went wrong while processing the payment.'],
};

function OrderDetail() {
  const { id } = useParams();
  const searchParams = useSearchParams();
  const paymentResult = searchParams.get('payment');
  const { user, loading: authLoading } = useAuth();

  const [order, setOrder] = useState(null);
  const [demoEnabled, setDemoEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const { data } = await orderApi.get(`/api/orders/${id}`);
      setOrder(data.order);
      setError('');
      return data.order;
    } catch (err) {
      setError(err.response?.status === 404 ? 'Order not found.' : getErrorMessage(err, 'Unable to load this order.'));
      return null;
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (authLoading || !user) return;
    load();
    orderApi
      .get('/api/orders/config')
      .then(({ data }) => setDemoEnabled(Boolean(data.config?.demo_enabled)))
      .catch(() => {});
  }, [authLoading, user, load]);

  // After a gateway redirect the webhook may land a moment later: poll while unpaid
  useEffect(() => {
    if (!order || order.status !== 'AWAITING_PAYMENT' || paymentResult !== 'success') return undefined;
    const timer = setInterval(load, 3000);
    return () => clearInterval(timer);
  }, [order, paymentResult, load]);

  // Keep the screen honest when the 15 minutes run out while the page is open
  useEffect(() => {
    if (!order || order.status !== 'AWAITING_PAYMENT' || !order.reservation_expires_at) return undefined;
    const wait = new Date(order.reservation_expires_at).getTime() - Date.now() + 20000;
    const timer = setTimeout(load, Math.max(wait, 5000));
    return () => clearTimeout(timer);
  }, [order, load]);

  const banner = paymentResult && PAYMENT_BANNER[paymentResult];

  return (
    <PageShell active="orders" breadcrumb={<><Link href="/orders">Your orders</Link> <span>/</span> {order?.order_code || 'Order'}</>} title="Order details">
      {authLoading || loading ? (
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
              <PaymentPanel order={order} demoEnabled={demoEnabled} onChange={setOrder} />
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
