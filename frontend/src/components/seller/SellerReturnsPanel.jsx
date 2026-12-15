'use client';

import { useCallback, useEffect, useState } from 'react';
import { orderApi } from '@/lib/servicesApi';
import { formatVnd, getErrorMessage } from '@/lib/format';
import orderStyles from '@/components/orders/orders.module.css';
import styles from './seller.module.css';

const BADGE = {
  REQUESTED: orderStyles.amber,
  APPROVED: orderStyles.blue,
  SHIPPED_BACK: orderStyles.blue,
  REFUNDED: orderStyles.green,
  REJECTED: orderStyles.red,
  DISPUTED: orderStyles.amber,
  CLOSED_DENIED: orderStyles.red,
};

/** Seller Central panel: approve/reject return requests and confirm received + restock + refund. */
export default function SellerReturnsPanel({ onChanged }) {
  const [returns, setReturns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notes, setNotes] = useState({});
  const [restockFlags, setRestockFlags] = useState({});
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      const { data } = await orderApi.get('/api/orders/seller/returns');
      setReturns(data.returns || []);
      setError('');
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to load return requests.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const decide = async (r, decision) => {
    const note = (notes[r.id] || '').trim();
    if (decision === 'reject' && note.length < 3) {
      return setError('Write a rejection reason (at least 3 characters) first.');
    }
    setBusyId(r.id);
    setError('');
    setNotice('');
    try {
      await orderApi.patch(`/api/orders/seller/returns/${r.id}/decision`, { decision, note });
      setNotice(`${r.rma_code} ${decision === 'approve' ? 'approved' : 'rejected'}.`);
      await load();
      onChanged?.();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyId('');
    }
  };

  const receive = async (r) => {
    const restock_items = restockFlags[r.id] !== false; // default true
    setBusyId(r.id);
    setError('');
    setNotice('');
    try {
      const { data } = await orderApi.post(`/api/orders/seller/returns/${r.id}/receive`, {
        restock_items,
        note: (notes[r.id] || '').trim(),
      });
      setNotice(`${r.rma_code} received & refunded (${data.refund?.status || 'REFUNDED'})${restock_items ? ' · stock restored' : ''}.`);
      await load();
      onChanged?.();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyId('');
    }
  };

  return (
    <section className={orderStyles.card} aria-labelledby="seller-returns-heading">
      <div className={orderStyles.cardHeader}>
        <div>
          <h2 id="seller-returns-heading">Return requests</h2>
          <p className={orderStyles.hint}>Approve or reject customer return requests, then confirm arrival to issue refunds and optionally restock.</p>
        </div>
        <button type="button" className={orderStyles.btn} onClick={load}>Refresh</button>
      </div>

      {error && <div className={`${orderStyles.notice} ${orderStyles.noticeError}`} role="alert">{error}</div>}
      {notice && <div className={`${orderStyles.notice} ${orderStyles.noticeSuccess}`} role="status">{notice}</div>}

      {loading ? (
        <p className={orderStyles.empty} role="status">Loading return requests…</p>
      ) : returns.length === 0 ? (
        <p className={orderStyles.empty}>No return requests yet.</p>
      ) : (
        returns.map((r) => (
          <div key={r.id} className={styles.pkg}>
            <div className={styles.pkgHead}>
              <div>
                <div className={orderStyles.code}>{r.rma_code} · {r.sub_order_code}</div>
                <p className={orderStyles.hint}>
                  Reason: <strong>{r.reason_code}</strong> · Refund: <strong>{formatVnd(r.refund_amount)}</strong>
                </p>
              </div>
              <span className={`${orderStyles.badge} ${BADGE[r.status] || ''}`}>{r.status}</span>
            </div>

            <p style={{ fontSize: 13, marginTop: 8 }}>{r.description}</p>
            {r.return_tracking_number && (
              <p className={orderStyles.hint} style={{ marginTop: 4 }}>
                Customer shipped back via <strong>{r.return_carrier}</strong> · {r.return_tracking_number}
              </p>
            )}
            {r.dispute_reason && (
              <p className={orderStyles.hint} style={{ marginTop: 4, color: '#a12622' }}>
                A-to-Z dispute opened: {r.dispute_reason}
              </p>
            )}

            {r.status === 'REQUESTED' && (
              <div className={styles.actions}>
                <input
                  type="text"
                  placeholder="Note (required to reject)"
                  value={notes[r.id] || ''}
                  onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))}
                  style={{ flex: 1, minWidth: 180 }}
                />
                <button type="button" className={`${orderStyles.btn} ${orderStyles.btnPrimary}`} disabled={busyId === r.id} onClick={() => decide(r, 'approve')}>
                  Approve return
                </button>
                <button type="button" className={`${orderStyles.btn} ${orderStyles.btnDanger}`} disabled={busyId === r.id} onClick={() => decide(r, 'reject')}>
                  Reject
                </button>
              </div>
            )}

            {r.status === 'SHIPPED_BACK' && (
              <div className={styles.actions}>
                <label className={orderStyles.hint}>
                  <input
                    type="checkbox"
                    checked={restockFlags[r.id] !== false}
                    onChange={(e) => setRestockFlags((f) => ({ ...f, [r.id]: e.target.checked }))}
                  />{' '}
                  Items intact — return to stock
                </label>
                <button type="button" className={`${orderStyles.btn} ${orderStyles.btnPrimary}`} disabled={busyId === r.id} onClick={() => receive(r)}>
                  {busyId === r.id ? 'Processing…' : 'Confirm received & refund'}
                </button>
              </div>
            )}
          </div>
        ))
      )}
    </section>
  );
}
