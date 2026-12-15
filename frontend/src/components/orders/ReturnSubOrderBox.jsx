'use client';

import { useState } from 'react';
import { orderApi } from '@/lib/servicesApi';
import { formatVnd, getErrorMessage } from '@/lib/format';
import styles from './orders.module.css';

const REASONS = [
  ['DAMAGED', 'Item arrived damaged / defective'],
  ['WRONG_ITEM', 'Received wrong item or variant'],
  ['NOT_AS_DESCRIBED', 'Not as described'],
  ['MISSING_PARTS', 'Missing parts or accessories'],
  ['CHANGED_MIND', 'No longer needed / changed mind'],
];

const CARRIERS = ['GHN', 'GHTK', 'ViettelPost', 'J&T Express', 'Other'];

const RETURN_BADGE = {
  REQUESTED: ['Return requested', styles.amber],
  APPROVED: ['Return approved', styles.blue],
  REJECTED: ['Return rejected', styles.red],
  SHIPPED_BACK: ['Shipped back', styles.blue],
  RECEIVED: ['Received by seller', styles.blue],
  REFUNDED: ['Refunded', styles.green],
  DISPUTED: ['A-to-Z claim open', styles.amber],
  CLOSED_DENIED: ['Claim denied', styles.red],
};

/**
 * Customer-facing Return & A-to-Z Guarantee box for a single DELIVERED sub-order.
 */
export default function ReturnSubOrderBox({ subOrder, onUpdated }) {
  const existing = subOrder.return_request;
  const [open, setOpen] = useState(false);
  const [reasonCode, setReasonCode] = useState('DAMAGED');
  const [description, setDescription] = useState('');
  const [evidenceInput, setEvidenceInput] = useState('');
  const [carrier, setCarrier] = useState(CARRIERS[0]);
  const [tracking, setTracking] = useState('');
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeReason, setDisputeReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (subOrder.status !== 'DELIVERED' && !existing) return null;

  const submitReturn = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const evidence_urls = evidenceInput
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      await orderApi.post('/api/orders/returns', {
        sub_order_id: subOrder.id,
        reason_code: reasonCode,
        description,
        evidence_urls,
      });
      setOpen(false);
      setDescription('');
      setEvidenceInput('');
      onUpdated?.();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const submitShipment = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await orderApi.patch(`/api/orders/returns/${existing.id}/ship`, { carrier, tracking_number: tracking });
      setTracking('');
      onUpdated?.();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const submitDispute = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await orderApi.post(`/api/orders/returns/${existing.id}/dispute`, { dispute_reason: disputeReason });
      setDisputeOpen(false);
      setDisputeReason('');
      onUpdated?.();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (!existing) {
    return (
      <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid #eceee9' }}>
        {!open ? (
          <button type="button" className={styles.btn} onClick={() => setOpen(true)}>
            Return or replace items
          </button>
        ) : (
          <form onSubmit={submitReturn} style={{ display: 'grid', gap: 10 }}>
            <strong style={{ fontSize: 13 }}>Request a return (14-day window)</strong>
            {error && <div className={`${styles.notice} ${styles.noticeError}`} role="alert">{error}</div>}
            <select className={styles.select} style={{ marginTop: 0 }} value={reasonCode} onChange={(e) => setReasonCode(e.target.value)} aria-label="Return reason">
              {REASONS.map(([code, label]) => (
                <option key={code} value={code}>{label}</option>
              ))}
            </select>
            <textarea
              placeholder="Describe the issue (10-2000 characters)…"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              style={{ border: '1px solid #c6cccd', borderRadius: 6, padding: 9, fontSize: 13, minHeight: 74 }}
            />
            <textarea
              placeholder="Optional evidence photo links (one https:// URL per line)"
              value={evidenceInput}
              onChange={(e) => setEvidenceInput(e.target.value)}
              style={{ border: '1px solid #c6cccd', borderRadius: 6, padding: 9, fontSize: 12, minHeight: 54 }}
            />
            <div className={styles.btnRow} style={{ marginTop: 0 }}>
              <button type="submit" className={`${styles.btn} ${styles.btnPrimary}`} disabled={busy}>
                {busy ? 'Submitting…' : `Submit return (${formatVnd(subOrder.total_amount)})`}
              </button>
              <button type="button" className={styles.btn} onClick={() => setOpen(false)} disabled={busy}>Cancel</button>
            </div>
          </form>
        )}
      </div>
    );
  }

  const [label, badgeClass] = RETURN_BADGE[existing.status] || [existing.status, ''];

  return (
    <div style={{ marginTop: 14, padding: 14, background: '#fbfbf8', border: '1px solid #e1e3df', borderRadius: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <strong style={{ fontSize: 13 }}>Return {existing.rma_code}</strong>
        <span className={`${styles.badge} ${badgeClass}`}>{label}</span>
      </div>
      <p className={styles.hint}>
        Reason: <strong>{existing.reason_code}</strong> · Refund amount: <strong>{formatVnd(existing.refund_amount)}</strong>
      </p>
      <p style={{ fontSize: 13, marginTop: 6 }}>{existing.description}</p>
      {existing.seller_note && (
        <p className={styles.hint} style={{ marginTop: 6 }}>Seller note: <strong>{existing.seller_note}</strong></p>
      )}
      {existing.return_tracking_number && (
        <p className={styles.hint} style={{ marginTop: 4 }}>
          Return shipment: <strong>{existing.return_carrier}</strong> · {existing.return_tracking_number}
        </p>
      )}
      {existing.refund_status && (
        <p className={styles.hint} style={{ marginTop: 4, color: '#25603a' }}>
          Refund status: <strong>{existing.refund_status}</strong>{existing.refund_id ? ` (${existing.refund_id})` : ''}
        </p>
      )}
      {existing.admin_note && (
        <p className={styles.hint} style={{ marginTop: 4 }}>A-to-Z resolution: <strong>{existing.admin_note}</strong></p>
      )}

      {error && <div className={`${styles.notice} ${styles.noticeError}`} role="alert">{error}</div>}

      {existing.status === 'APPROVED' && (
        <form onSubmit={submitShipment} className={styles.btnRow} style={{ alignItems: 'center' }}>
          <select value={carrier} onChange={(e) => setCarrier(e.target.value)} style={{ border: '1px solid #c6cccd', borderRadius: 6, padding: '8px 10px', fontSize: 12 }}>
            {CARRIERS.map((c) => <option key={c}>{c}</option>)}
          </select>
          <input
            type="text"
            placeholder="Return tracking number"
            value={tracking}
            onChange={(e) => setTracking(e.target.value)}
            style={{ border: '1px solid #c6cccd', borderRadius: 6, padding: '8px 10px', fontSize: 12, flex: 1, minWidth: 160 }}
          />
          <button type="submit" className={`${styles.btn} ${styles.btnPrimary}`} disabled={busy}>
            {busy ? 'Saving…' : 'Mark shipped back'}
          </button>
        </form>
      )}

      {existing.status === 'REJECTED' && (
        <div style={{ marginTop: 10 }}>
          {!disputeOpen ? (
            <button type="button" className={`${styles.btn} ${styles.btnDanger}`} onClick={() => setDisputeOpen(true)}>
              File A-to-Z Guarantee claim
            </button>
          ) : (
            <form onSubmit={submitDispute} style={{ display: 'grid', gap: 8 }}>
              <textarea
                placeholder="Explain to Amazon Admin why this return should be refunded (10-2000 characters)…"
                value={disputeReason}
                onChange={(e) => setDisputeReason(e.target.value)}
                style={{ border: '1px solid #c6cccd', borderRadius: 6, padding: 8, fontSize: 12, minHeight: 64 }}
              />
              <div className={styles.btnRow} style={{ marginTop: 0 }}>
                <button type="submit" className={`${styles.btn} ${styles.btnDanger}`} disabled={busy}>
                  {busy ? 'Filing…' : 'Submit A-to-Z claim'}
                </button>
                <button type="button" className={styles.btn} onClick={() => setDisputeOpen(false)} disabled={busy}>Cancel</button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
