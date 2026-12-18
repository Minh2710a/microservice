'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { orderApi } from '@/lib/servicesApi';
import { formatVnd, getErrorMessage } from '@/lib/format';
import { StatusBadge, SubOrderStepper } from '@/components/orders/orderUi';
import orderStyles from '@/components/orders/orders.module.css';
import styles from './seller.module.css';

const TABS = [
  ['', 'All'],
  ['PENDING', 'Pending'],
  ['CONFIRMED', 'To pack'],
  ['PACKING', 'Packing'],
  ['SHIPPING', 'Shipping'],
  ['DELIVERED', 'Delivered'],
  ['CANCELLED', 'Cancelled'],
];
const CARRIERS = ['GHN', 'GHTK', 'ViettelPost', 'J&T Express', 'Other'];
const ACTION_LABEL = {
  PACKING: 'Start packing',
  SHIPPING: 'Hand over to carrier',
  DELIVERED: 'Mark as delivered',
  CANCELLED: 'Cancel & refund',
};

/** Fulfilment queue: every button is an allowed transition of the strict state machine. */
export default function PackagesPanel({ onChanged }) {
  const { user } = useAuth();
  const [status, setStatus] = useState('');
  const [packages, setPackages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState({});
  const [cancellingId, setCancellingId] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    orderApi.get('/api/orders/seller/sub-orders', { params: { status: status || undefined, limit: 50 }, signal })
      .then(({ data }) => {
        if (!signal.aborted) setPackages(data.sub_orders || []);
      })
      .catch(err => {
        if (!signal.aborted) setError(getErrorMessage(err, 'Unable to load your orders.'));
      })
      .finally(() => { if (!signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [status, revision]);

  const draftOf = (id) => drafts[id] || { carrier: CARRIERS[0], tracking: '', cancelReason: '' };
  const setDraft = (id, patch) => setDrafts((d) => ({ ...d, [id]: { ...draftOf(id), ...patch } }));

  const move = async (pkg, toStatus) => {
    const draft = draftOf(pkg.id);
    if (toStatus === 'CANCELLED') {
      if (draft.cancelReason.trim().length < 3) {
        return setError('Enter a cancellation reason (at least 3 characters).');
      }
      if (!window.confirm(`Cancel ${pkg.sub_order_code}, return its stock and refund ${formatVnd(pkg.total_amount)}?`)) {
        return undefined;
      }
    }

    setBusy(`${pkg.id}:${toStatus}`);
    setError('');
    setNotice('');
    try {
      const { data } = await orderApi.patch(`/api/orders/seller/sub-orders/${pkg.id}/status`, {
        to_status: toStatus,
        ...(toStatus === 'SHIPPING' ? { tracking_number: draft.tracking, carrier: draft.carrier } : {}),
        ...(toStatus === 'CANCELLED' ? { note: draft.cancelReason } : {}),
      });
      setCancellingId('');
      setNotice(
        toStatus === 'CANCELLED' && data.refund
          ? `${pkg.sub_order_code} cancelled · stock returned · ${data.refund.message || 'Refund recorded'}`
          : `${pkg.sub_order_code} → ${toStatus}`
      );
      setRevision(value => value + 1);
      onChanged?.();
    } catch (err) {
      // The state machine's answer is the lesson (e.g. "A CONFIRMED package can only move to PACKING or CANCELLED")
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
          <p className={orderStyles.hint}>Confirmed → Packing → Shipping → Delivered (or Cancel &amp; refund while Confirmed). Steps cannot be skipped or undone.</p>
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
            onClick={() => { if (status !== value) { setLoading(true); setStatus(value); } }}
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
          const forwardStatuses = pkg.next_statuses.filter((s) => s !== 'CANCELLED');
          const canCancel = pkg.next_statuses.includes('CANCELLED');
          const showingCancel = cancellingId === pkg.id;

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
                  {forwardStatuses.map((next) => (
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

                  {canCancel && !showingCancel && (
                    <button
                      type="button"
                      className={`${orderStyles.btn} ${orderStyles.btnDanger}`}
                      disabled={Boolean(busy)}
                      onClick={() => setCancellingId(pkg.id)}
                    >
                      {ACTION_LABEL.CANCELLED}
                    </button>
                  )}

                  {user?.role === 'admin' && pkg.status !== 'SHIPPING' && (
                    <button type="button" className={orderStyles.btn} disabled={Boolean(busy)} onClick={() => move(pkg, 'DELIVERED')} title="Complete each shipping step in order">
                      Try skipping to Delivered
                    </button>
                  )}
                </div>
              )}

              {showingCancel && (
                <div className={styles.actions}>
                  <input
                    type="text"
                    placeholder="Reason for cancellation (required)"
                    value={draft.cancelReason}
                    maxLength={500}
                    onChange={(e) => setDraft(pkg.id, { cancelReason: e.target.value })}
                    aria-label="Cancellation reason"
                    style={{ flex: 1, minWidth: 200 }}
                  />
                  <button
                    type="button"
                    className={`${orderStyles.btn} ${orderStyles.btnDanger}`}
                    disabled={Boolean(busy)}
                    onClick={() => move(pkg, 'CANCELLED')}
                  >
                    {busy === `${pkg.id}:CANCELLED` ? 'Cancelling…' : 'Confirm cancel & refund'}
                  </button>
                  <button type="button" className={orderStyles.btn} disabled={Boolean(busy)} onClick={() => setCancellingId('')}>
                    Keep order
                  </button>
                </div>
              )}
            </div>
          );
        })
      )}
    </section>
  );
}
