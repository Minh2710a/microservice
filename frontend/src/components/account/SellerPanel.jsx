'use client';

import { useCallback, useEffect, useState } from 'react';
import api from '@/lib/axios';
import { useAuth } from '@/context/AuthContext';
import { getErrorMessage } from '@/lib/format';
import styles from './account.module.css';

const EMPTY_FORM = {
  shop_name: '',
  description: '',
  phone: '',
  business_address: '',
  tax_code: '',
};

const STATUS_BADGE = {
  pending: styles.badgeAmber,
  approved: styles.badgeGreen,
  rejected: styles.badgeRed,
};

export default function SellerPanel() {
  const { user, checkAuth } = useAuth();
  const [application, setApplication] = useState(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/api/auth/seller/application');
      setApplication(data.application);
      setError('');
      return data.application;
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to load your seller application.'));
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load().then((app) => {
      // Approved while the access token still says "customer": refresh the session once
      // so the new role is picked up.
      if (app?.status === 'approved' && user?.role === 'customer') {
        checkAuth();
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  const setField = (name, value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    if (fieldErrors[name]) setFieldErrors((prev) => ({ ...prev, [name]: null }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setSuccess('');
    try {
      const { data } = await api.post('/api/auth/seller/apply', form);
      setApplication(data.application);
      setForm(EMPTY_FORM);
      setFieldErrors({});
      setSuccess('Application submitted. We will review it shortly.');
    } catch (err) {
      if (err.response?.data?.errors) {
        setFieldErrors(err.response.data.errors);
      } else {
        setError(getErrorMessage(err));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const field = (name, label, { textarea = false, full = false, placeholder = '' } = {}) => {
    const Tag = textarea ? 'textarea' : 'input';
    return (
      <div className={`${styles.field} ${full ? styles.fieldFull : ''} ${fieldErrors[name] ? styles.fieldInvalid : ''}`}>
        <label htmlFor={`seller-${name}`}>{label}</label>
        <Tag
          id={`seller-${name}`}
          value={form[name]}
          placeholder={placeholder}
          onChange={(e) => setField(name, e.target.value)}
        />
        {fieldErrors[name] && <span className={styles.fieldError}>{fieldErrors[name]}</span>}
      </div>
    );
  };

  const isSeller = user?.role === 'seller';
  const isAdmin = user?.role === 'admin';
  const canApply = !isSeller && !isAdmin && application?.status !== 'pending';

  return (
    <section className={styles.section} aria-labelledby="seller-heading">
      <div className={styles.sectionHeader}>
        <div>
          <h2 id="seller-heading">Sell on Amazon Clone</h2>
          <p className={styles.sectionHint}>
            Upgrade your customer account to a seller account. Your shop details are reviewed by our team first.
          </p>
        </div>
        {application && (
          <span className={`${styles.badge} ${STATUS_BADGE[application.status] || ''}`}>
            Application {application.status}
          </span>
        )}
      </div>

      {error && <div className={`${styles.notice} ${styles.noticeError}`} role="alert">{error}</div>}
      {success && <div className={`${styles.notice} ${styles.noticeSuccess}`} role="status">{success}</div>}

      {loading ? (
        <p className={styles.empty} role="status">Loading…</p>
      ) : (
        <>
          {isSeller && (
            <p className={styles.empty}>
              Your account is a <strong>seller</strong> account
              {application?.shop_name ? <> for <strong>{application.shop_name}</strong></> : null}.
            </p>
          )}

          {isAdmin && <p className={styles.empty}>Administrators cannot apply as sellers.</p>}

          {application?.status === 'pending' && (
            <p className={styles.empty}>
              Your application for <strong>{application.shop_name}</strong> is waiting for review.
            </p>
          )}

          {application?.status === 'rejected' && !isSeller && (
            <div className={styles.reviewNote}>
              Your last application (<strong>{application.shop_name}</strong>) was rejected
              {application.review_note ? <>: {application.review_note}</> : '.'} You can apply again below.
            </div>
          )}

          {canApply && (
            <form className={styles.form} onSubmit={handleSubmit} noValidate>
              {field('shop_name', 'Shop name')}
              {field('phone', 'Contact phone')}
              {field('business_address', 'Business address', { full: true })}
              {field('tax_code', 'Tax code (optional)')}
              {field('description', 'What will you sell?', {
                textarea: true,
                full: true,
                placeholder: 'Tell us about your shop and products (at least 10 characters)',
              })}
              <div className={styles.formActions}>
                <button type="submit" className={`${styles.btn} ${styles.btnPrimary}`} disabled={submitting}>
                  {submitting ? 'Submitting…' : 'Submit application'}
                </button>
              </div>
            </form>
          )}
        </>
      )}
    </section>
  );
}

