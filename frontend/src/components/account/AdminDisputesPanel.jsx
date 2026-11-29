'use client';

import { useCallback, useEffect, useState } from 'react';
import { orderApi } from '@/lib/servicesApi';
import { formatVnd, getErrorMessage } from '@/lib/format';
import styles from './account.module.css';

/** Admin only: resolve A-to-Z Guarantee disputes (status = DISPUTED). */
export default function AdminDisputesPanel() {
  const [disputes, setDisputes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notes, setNotes] = useState({});
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = useCallback(async () => {
    try {
      const { data } = await orderApi.get('/api/orders/admin/disputes?status=DISPUTED');
      setDisputes(data.disputes || []);
      setError('');
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to load A-to-Z disputes.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const resolve = async (d, decision) => {
    const note = (notes[d.id] || '').trim();
    if (note.length < 3) return setError('Write a resolution note (at least 3 characters) first.');

    setBusyId(d.id);
    setError('');
    setSuccess('');
    try {
      await orderApi.post(`/api/orders/admin/disputes/${d.id}/resolve`, { decision, note });
      setSuccess(
        decision === 'refund_customer'
          ? `${d.rma_code}: ruled in favor of customer (refund issued).`
          : `${d.rma_code}: A-to-Z claim denied.`
      );
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyId('');
    }
  };

  return (
    <section className={styles.section} aria-labelledby="disputes-heading">
      <div className={styles.sectionHeader}>
        <div>
          <h2 id="disputes-heading">A-to-Z Guarantee disputes</h2>
          <p className={styles.sectionHint}>Customer claims escalated after a seller rejected a return request.</p>
        </div>
        <span className={`${styles.badge} ${styles.badgeAmber}`}>{disputes.length} open</span>
      </div>

      {error && <div className={`${styles.notice} ${styles.noticeError}`} role="alert">{error}</div>}
      {success && <div className={`${styles.notice} ${styles.noticeSuccess}`} role="status">{success}</div>}

      {loading ? (
        <p className={styles.empty} role="status">Loading disputes…</p>
      ) : disputes.length === 0 ? (
        <p className={styles.empty}>No open A-to-Z disputes.</p>
      ) : (
        <ul className={styles.list}>
          {disputes.map((d) => (
            <li key={d.id} className={styles.row}>
              <div className={styles.rowMain}>
                <div className={styles.rowTitle}>
                  {d.rma_code} · {d.sub_order_code} ({d.seller_name})
                </div>
                <div className={styles.rowMeta}>
                  Reason: {d.reason_code} · Refund requested: {formatVnd(d.refund_amount)}
                </div>
                <div className={styles.reviewNote}><strong>Customer return:</strong> {d.description}</div>
                {d.seller_note && <div className={styles.reviewNote}><strong>Seller rejected:</strong> {d.seller_note}</div>}
                {d.dispute_reason && <div className={styles.reviewNote}><strong>A-to-Z claim:</strong> {d.dispute_reason}</div>}
              </div>
              <div className={styles.rowActions}>
                <input
                  className={styles.inlineInput}
                  placeholder="Admin ruling note (required)"
                  value={notes[d.id] || ''}
                  onChange={(e) => setNotes((n) => ({ ...n, [d.id]: e.target.value }))}
                  aria-label={`Ruling note for ${d.rma_code}`}
                />
                <button type="button" className={`${styles.btn} ${styles.btnPrimary}`} disabled={busyId === d.id} onClick={() => resolve(d, 'refund_customer')}>
                  Refund customer
                </button>
                <button type="button" className={`${styles.btn} ${styles.btnDanger}`} disabled={busyId === d.id} onClick={() => resolve(d, 'deny_claim')}>
                  Deny claim
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
