'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { orderApi } from '@/lib/servicesApi';
import { formatVnd, getErrorMessage } from '@/lib/format';
import PageShell from '@/components/orders/PageShell';
import RevenueChart from '@/components/seller/RevenueChart';
import StockPanel from '@/components/seller/StockPanel';
import PackagesPanel from '@/components/seller/PackagesPanel';
import VouchersPanel from '@/components/seller/VouchersPanel';
import SellerReturnsPanel from '@/components/seller/SellerReturnsPanel';
import orderStyles from '@/components/orders/orders.module.css';
import styles from '@/components/seller/seller.module.css';

const DAYS = 14;

export default function SellerCentralPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const isSeller = user?.role === 'seller' || user?.role === 'admin';

  const [dashboard, setDashboard] = useState(null);
  const [stockItems, setStockItems] = useState([]);
  const [stockRefresh, setStockRefresh] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!authLoading && !user) router.replace('/signin?redirect=/seller');
  }, [authLoading, user, router]);

  const loadDashboard = useCallback(async () => {
    try {
      const { data } = await orderApi.get('/api/orders/seller/dashboard', { params: { days: DAYS } });
      setDashboard(data.dashboard);
      setError('');
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to load the dashboard.'));
    }
  }, []);

  useEffect(() => {
    if (isSeller) loadDashboard();
  }, [isSeller, loadDashboard]);

  const lowStock = stockItems.filter((i) => i.low_stock).length;
  const totals = dashboard?.totals;

  return (
    <PageShell active="seller" breadcrumb="Seller Central" title="Seller Central">
      {authLoading || !user ? (
        <p className="muted" role="status">Checking session…</p>
      ) : !isSeller ? (
        <section className={`${orderStyles.card} ${styles.accessNotice}`}>
          <span className={styles.accessIcon} aria-hidden="true">🔒</span>
          <h2>Seller account required</h2>
          <p className={orderStyles.hint} style={{ maxWidth: 460, margin: '8px auto 0', fontSize: 13 }}>
            You are currently signed in as a <strong>{user.role}</strong>. Seller Central is only available for approved Seller or Admin accounts.
          </p>
          <div className={orderStyles.btnRow} style={{ justifyContent: 'center', marginTop: 20 }}>
            <Link className={`${orderStyles.btn} ${orderStyles.btnPrimary}`} href="/account">
              Apply to become a seller →
            </Link>
            <Link className={orderStyles.btn} href="/checkout">
              Back to shopping
            </Link>
          </div>
        </section>
      ) : (
        <div className={orderStyles.stack}>
          {error && <div className={`${orderStyles.notice} ${orderStyles.noticeError}`} role="alert">{error}</div>}

          <div className={styles.cards}>
            <div className={styles.cardStat}><span>Revenue · last {DAYS} days</span><strong>{totals ? formatVnd(totals.recent_revenue) : '…'}</strong></div>
            <div className={styles.cardStat}><span>Revenue · all time</span><strong>{totals ? formatVnd(totals.revenue) : '…'}</strong></div>
            <div className={styles.cardStat}><span>To process</span><strong>{totals ? totals.to_process : '…'}</strong></div>
            <div className={styles.cardStat}><span>In transit</span><strong>{totals ? totals.in_transit : '…'}</strong></div>
            <div className={styles.cardStat}><span>Delivered</span><strong>{totals ? totals.delivered : '…'}</strong></div>
            <div className={`${styles.cardStat} ${lowStock ? styles.cardWarn : ''}`}><span>Low stock items</span><strong>{lowStock}</strong></div>
          </div>

          <section className={orderStyles.card}>
            <div className={orderStyles.cardHeader}>
              <div>
                <h2>Product Catalog, Buy Box Offers &amp; R2 Media</h2>
                <p className={orderStyles.hint}>
                  Manage hierarchical categories, SPUs/SKUs, seller Buy Box offers, and direct Cloudflare R2 media uploads.
                </p>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <Link href="/catalog/manage" className={`${orderStyles.btn} ${orderStyles.btnPrimary}`}>
                  Manage Catalog &amp; Offers →
                </Link>
                <Link href="/products" className={orderStyles.btn}>
                  View Public Catalog
                </Link>
              </div>
            </div>
          </section>

          <section className={orderStyles.card} aria-labelledby="revenue-heading">
            <div className={orderStyles.cardHeader}>
              <div>
                <h2 id="revenue-heading">Revenue per day</h2>
                <p className={orderStyles.hint}>Merchandise value of paid packages, by the day they were confirmed.</p>
              </div>
              <button type="button" className={orderStyles.btn} onClick={loadDashboard}>Refresh</button>
            </div>
            {dashboard ? <RevenueChart daily={dashboard.daily} /> : <p className={orderStyles.empty}>Loading…</p>}

            {dashboard?.top_products.length > 0 && (
              <>
                <h3 style={{ fontSize: 13, marginTop: 18 }}>Best sellers</h3>
                {dashboard.top_products.map((p) => (
                  <div key={p.sku_id} className={orderStyles.summaryRow}>
                    <span>{p.product_title} <span className={orderStyles.hint}>{p.variant_label}</span></span>
                    <span>{p.units} sold · {formatVnd(p.revenue)}</span>
                  </div>
                ))}
              </>
            )}
          </section>

          <div className={styles.twoCols}>
            <PackagesPanel onChanged={() => { loadDashboard(); setStockRefresh((n) => n + 1); }} />
            <StockPanel onItems={setStockItems} refreshSignal={stockRefresh} />
          </div>

          <SellerReturnsPanel onChanged={() => { loadDashboard(); setStockRefresh((n) => n + 1); }} />
          <VouchersPanel />
        </div>
      )}
    </PageShell>
  );
}
