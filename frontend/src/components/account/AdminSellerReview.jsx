'use client';

import { useCallback, useEffect, useState } from 'react';
import api from '@/lib/axios';
import { getErrorMessage } from '@/lib/format';
import styles from './account.module.css';

/** Admin only: review pending seller applications. */
export default function AdminSellerReview() {
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notes, setNotes] = useState({});
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/api/auth/admin/seller-applications?status=pending');
      setApplications(data.applications || []);
      setError('');
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to load seller applications.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const review = async (application, action) => {
    const note = (notes[application.id] || '').trim();
    if (action === 'reject' && note.length < 3) {
      setError('Please write a reason before rejecting an application.');
      return;
    }

    setBusyId(application.id);
    setError('');
    setSuccess('');
    try {
      await api.post(`/api/auth/admin/seller-applications/${application.id}/${action}`, { note });
      setSuccess(
        action === 'approve'
          ? `${application.shop_name} approved. ${application.applicant_name} is now a seller.`
          : `${application.shop_name} rejected.`
      );
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
      await load();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className={styles.section} aria-labelledby="admin-heading">
      <div className={styles.sectionHeader}>
        <div>
          <h2 id="admin-heading">Seller applications</h2>
          <p className={styles.sectionHint}>Pending shop applications waiting for an administrator.</p>
        </div>
        <span className={`${styles.badge} ${styles.badgeAmber}`}>{applications.length} pending</span>
      </div>

      {error && <div className={`${styles.notice} ${styles.noticeError}`} role="alert">{error}</div>}
      {success && <div className={`${styles.notice} ${styles.noticeSuccess}`} role="status">{success}</div>}

      {loading ? (
        <p className={styles.empty} role="status">Loading applications…</p>
      ) : applications.length === 0 ? (
        <p className={styles.empty}>No applications are waiting for review.</p>
      ) : (
        <ul className={styles.list}>
          {applications.map((application) => (
            <li key={application.id} className={styles.row}>
              <div className={styles.rowMain}>
                <div className={styles.rowTitle}>{application.shop_name}</div>
                <div className={styles.rowMeta}>
                  {application.applicant_name} · {application.applicant_email} · {application.phone}
                </div>
                <div className={styles.rowMeta}>{application.business_address}</div>
                {application.tax_code && <div className={styles.rowMeta}>Tax code: {application.tax_code}</div>}
                <div className={styles.reviewNote}>{application.description}</div>
              </div>
              <div className={styles.rowActions}>
                <input
                  className={styles.inlineInput}
                  placeholder="Note (required to reject)"
                  value={notes[application.id] || ''}
                  onChange={(e) => setNotes((prev) => ({ ...prev, [application.id]: e.target.value }))}
                  aria-label={`Review note for ${application.shop_name}`}
                />
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnPrimary}`}
                  onClick={() => review(application, 'approve')}
                  disabled={busyId !== null}
                >
                  Approve
                </button>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnDanger}`}
                  onClick={() => review(application, 'reject')}
                  disabled={busyId !== null}
                >
                  Reject
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

