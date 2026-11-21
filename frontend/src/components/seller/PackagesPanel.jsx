'use client';

import { useCallback, useEffect, useState } from 'react';
import { orderApi } from '@/lib/servicesApi';
import { formatVnd, getErrorMessage } from '@/lib/format';
import { StatusBadge, SubOrderStepper } from '@/components/orders/orderUi';
import orderStyles from '@/components/orders/orders.module.css';
import styles from './seller.module.css';

const TABS = [
  ['', 'All'],
  ['CONFIRMED', 'To pack'],
  ['PACKING', 'Packing'],
  ['SHIPPING', 'Shipping'],
  ['DELIVERED', 'Delivered'],
];
const CARRIERS = ['GHN', 'GHTK', 'ViettelPost', 'J&T Express', 'Other'];
const ACTION_LABEL = { PACKING: 'Start packing', SHIPPING: 'Hand over to carrier', DELIVERED: 'Mark as delivered' };

/** Fulfilment queue: every button is the single next step the state machine allows. */
export default function PackagesPanel({ onChanged }) {
  const [status, setStatus] = useState('');
  const [packages, setPackages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState({});
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      const { data } = await orderApi.get('/api/orders/seller/sub-orders', { params: { ...(status ? { status } : {}), limit: 50 } });
      setPackages(data.sub_orders || []);
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to load your orders.'));
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  const draftOf = (id) => drafts[id] || { carrier: CARRIERS[0], tracking: '' };
  const setDraft = (id, patch) => setDrafts((d) => ({ ...d, [id]: { ...draftOf(id), ...patch } }));

  const move = async (pkg, toStatus) => {
    const draft = draftOf(pkg.id);
    setBusy(`${pkg.id}:${toStatus}`);
    setError('');
    setNotice('');
    try {
      await orderApi.patch(`/api/orders/seller/sub-orders/${pkg.id}/status`, {
        to_status: toStatus,
        ...(toStatus === 'SHIPPING' ? { tracking_number: draft.tracking, carrier: draft.carrier } : {}),
      });
      setNotice(`${pkg.sub_order_code} → ${toStatus}`);
      await load();
      onChanged?.();
    } catch (err) {
      // The state machine's answer is the lesson (e.g. "A CONFIRMED package can only move to PACKING")
      setError(getErrorMessage(err));
    } finally {
      setBusy('');
    }
  };

  return (
    <section className={orderStyles.card} aria-labelledby="packages-heading">
      <div className={orderStyles.cardHeader}>
        <div>
          <h2 id="packages-heading">Orders to fulfil</h2>
          <p className={orderStyles.hint}>Confirmed → Packing → Shipping → Delivered. Steps cannot be skipped or undone.</p>
        </div>
      </div>

      <div className={styles.tabs} role="tablist">
        {TABS.map(([value, label]) => (
          <button
            key={value || 'all'}
            type="button"
            role="tab"
            aria-selected={status === value}
            className={`${styles.tab} ${status === value ? styles.tabOn : ''}`}
            onClick={() => setStatus(value)}
          >
            {label}
          </button>
        ))}
      </div>

      {error && <div className={`${orderStyles.notice} ${orderStyles.noticeError}`} role="alert">{error}</div>}
      {notice && <div className={`${orderStyles.notice} ${orderStyles.noticeSuccess}`} role="status">{notice}</div>}

      {loading ? (
        <p className={orderStyles.empty} role="status">Loading orders…</p>
      ) : packages.length === 0 ? (
        <p className={orderStyles.empty}>Nothing here yet. Paid orders for your products show up in this list.</p>
      ) : (
        packages.map((pkg) => {
          const draft = draftOf(pkg.id);
          return (
            <div key={pkg.id} className={styles.pkg}>
              <div className={styles.pkgHead}>
                <div>
                  <div className={orderStyles.code}>{pkg.sub_order_code}</div>
                  <p className={orderStyles.hint}>{new Date(pkg.confirmed_at || pkg.created_at).toLocaleString()} · {formatVnd(pkg.subtotal_amount)}</p>
                </div>
                <StatusBadge status={pkg.status} />
              </div>

              <SubOrderStepper status={pkg.status} />

              {pkg.items.map((item) => (
                <div key={item.sku_id} className={orderStyles.line}>
                  <div className={orderStyles.lineMain}>
                    <div className={orderStyles.title}>{item.product_title}</div>
                    <div className={orderStyles.meta}>{item.variant_label} × {item.quantity}</div>
                  </div>
                  <div className={orderStyles.price}>{formatVnd(item.line_total)}</div>
                </div>
              ))}

              <div className={styles.shipTo}>
                Ship to <strong>{pkg.shipping_address?.recipient_name}</strong> · {pkg.shipping_address?.phone} ·{' '}
                {[pkg.shipping_address?.address_line, pkg.shipping_address?.ward, pkg.shipping_address?.district, pkg.shipping_address?.city].filter(Boolean).join(', ')}
                {pkg.tracking_number && <> · <strong>{pkg.carrier}</strong> {pkg.tracking_number}</>}
              </div>

              {pkg.next_statuses.length > 0 && (
                <div className={styles.actions}>
                  {pkg.next_statuses.map((next) => (
                    <span key={next} className={styles.actions} style={{ marginTop: 0 }}>
                      {next === 'SHIPPING' && (
                        <>
                          <select value={draft.carrier} onChange={(e) => setDraft(pkg.id, { carrier: e.target.value })} aria-label="Carrier">
                            {CARRIERS.map((c) => <option key={c}>{c}</option>)}
                          </select>
                          <input
                            type="text"
                            placeholder="Tracking number"
                            value={draft.tracking}
                            onChange={(e) => setDraft(pkg.id, { tracking: e.target.value })}
                            aria-label="Tracking number"
                          />
                        </>
                      )}
                      <button
                        type="button"
                        className={`${orderStyles.btn} ${orderStyles.btnPrimary}`}
                        disabled={Boolean(busy)}
                        onClick={() => move(pkg, next)}
                      >
                        {busy === `${pkg.id}:${next}` ? 'Saving…' : ACTION_LABEL[next]}
                      </button>
                    </span>
                  ))}
                  {pkg.status !== 'SHIPPING' && (
                    <button type="button" className={orderStyles.btn} disabled={Boolean(busy)} onClick={() => move(pkg, 'DELIVERED')} title="Demo: the server refuses to skip steps">
                      Try skipping to Delivered
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })
      )}
    </section>
  );
}
