'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { orderApi } from '@/lib/servicesApi';
import { formatVnd, getErrorMessage } from '@/lib/format';
import orderStyles from '@/components/orders/orders.module.css';
import accountStyles from '@/components/account/account.module.css';
import styles from './seller.module.css';

const EMPTY = {
  code: '',
  title: '',
  discount_type: 'PERCENT',
  discount_value: '10',
  max_discount_amount: '300000',
  min_order_amount: '0',
  usage_limit: '50',
  per_user_limit: '1',
  expires_in_days: '30',
  is_flash_coupon: false,
};

const describeVoucher = (v) => {
  if (v.discount_type === 'FREE_SHIPPING') return `Free shipping up to ${formatVnd(v.discount_value)}`;
  if (v.discount_type === 'PERCENT') {
    return `${v.discount_value}% off${v.max_discount_amount ? ` (max ${formatVnd(v.max_discount_amount)})` : ''}`;
  }
  return `${formatVnd(v.discount_value)} off`;
};

/** Seller & Admin voucher management (create shop/platform vouchers, toggle active, view usage). */
export default function VouchersPanel() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [vouchers, setVouchers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [fieldErrors, setFieldErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      const { data } = await orderApi.get('/api/orders/seller/vouchers');
      setVouchers(data.vouchers || []);
      setError('');
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to load vouchers.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const setField = (name, value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    if (fieldErrors[name]) setFieldErrors((prev) => ({ ...prev, [name]: null }));
  };

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    setFieldErrors({});
    try {
      const { data } = await orderApi.post('/api/orders/seller/vouchers', {
        ...form,
        scope: isAdmin ? 'PLATFORM' : 'SELLER',
      });
      setNotice(`Voucher ${data.voucher.code} created.`);
      setForm(EMPTY);
      setFormOpen(false);
      await load();
    } catch (err) {
      if (err.response?.data?.errors) setFieldErrors(err.response.data.errors);
      else setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (v) => {
    setBusyId(v.id);
    setError('');
    try {
      await orderApi.patch(`/api/orders/seller/vouchers/${v.id}/toggle`);
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyId('');
    }
  };

  return (
    <section className={orderStyles.card} aria-labelledby="vouchers-heading">
      <div className={orderStyles.cardHeader}>
        <div>
          <h2 id="vouchers-heading">{isAdmin ? 'Platform & Shop Vouchers' : 'Shop Vouchers'}</h2>
          <p className={orderStyles.hint}>
            {isAdmin
              ? 'Create platform-wide promo codes or freeship vouchers. Customers can stack 1 platform code with 1 shop code.'
              : 'Create promo codes for your shop. Applied sequentially before platform vouchers.'}
          </p>
        </div>
        {!formOpen && (
          <button type="button" className={`${orderStyles.btn} ${orderStyles.btnPrimary}`} onClick={() => setFormOpen(true)}>
            + Create voucher
          </button>
        )}
      </div>

      {error && <div className={`${orderStyles.notice} ${orderStyles.noticeError}`} role="alert">{error}</div>}
      {notice && <div className={`${orderStyles.notice} ${orderStyles.noticeSuccess}`} role="status">{notice}</div>}

      {formOpen && (
        <form className={accountStyles.form} onSubmit={submit} noValidate style={{ marginBottom: 16 }}>
          <div className={`${accountStyles.field} ${fieldErrors.code ? accountStyles.fieldInvalid : ''}`}>
            <label htmlFor="v-code">Code (e.g. SAVE15)</label>
            <input id="v-code" value={form.code} onChange={(e) => setField('code', e.target.value.toUpperCase())} />
            {fieldErrors.code && <span className={accountStyles.fieldError}>{fieldErrors.code}</span>}
          </div>
          <div className={`${accountStyles.field} ${fieldErrors.title ? accountStyles.fieldInvalid : ''}`}>
            <label htmlFor="v-title">Title</label>
            <input id="v-title" value={form.title} placeholder="10% off orders over 500k" onChange={(e) => setField('title', e.target.value)} />
            {fieldErrors.title && <span className={accountStyles.fieldError}>{fieldErrors.title}</span>}
          </div>
          <div className={accountStyles.field}>
            <label htmlFor="v-type">Discount type</label>
            <select id="v-type" value={form.discount_type} onChange={(e) => setField('discount_type', e.target.value)}>
              <option value="PERCENT">Percent (%)</option>
              <option value="FIXED_AMOUNT">Fixed amount (VND)</option>
              <option value="FREE_SHIPPING">Free shipping (VND cap)</option>
            </select>
          </div>
          <div className={`${accountStyles.field} ${fieldErrors.discount_value ? accountStyles.fieldInvalid : ''}`}>
            <label htmlFor="v-val">{form.discount_type === 'PERCENT' ? 'Percent (1-90)' : 'Amount (VND)'}</label>
            <input id="v-val" type="number" value={form.discount_value} onChange={(e) => setField('discount_value', e.target.value)} />
            {fieldErrors.discount_value && <span className={accountStyles.fieldError}>{fieldErrors.discount_value}</span>}
          </div>
          {form.discount_type === 'PERCENT' && (
            <div className={`${accountStyles.field} ${fieldErrors.max_discount_amount ? accountStyles.fieldInvalid : ''}`}>
              <label htmlFor="v-max">Max discount (VND, optional)</label>
              <input id="v-max" type="number" value={form.max_discount_amount} onChange={(e) => setField('max_discount_amount', e.target.value)} />
              {fieldErrors.max_discount_amount && <span className={accountStyles.fieldError}>{fieldErrors.max_discount_amount}</span>}
            </div>
          )}
          <div className={`${accountStyles.field} ${fieldErrors.min_order_amount ? accountStyles.fieldInvalid : ''}`}>
            <label htmlFor="v-min">Min order amount (VND)</label>
            <input id="v-min" type="number" value={form.min_order_amount} onChange={(e) => setField('min_order_amount', e.target.value)} />
            {fieldErrors.min_order_amount && <span className={accountStyles.fieldError}>{fieldErrors.min_order_amount}</span>}
          </div>
          <div className={`${accountStyles.field} ${fieldErrors.usage_limit ? accountStyles.fieldInvalid : ''}`}>
            <label htmlFor="v-limit">Total uses</label>
            <input id="v-limit" type="number" value={form.usage_limit} onChange={(e) => setField('usage_limit', e.target.value)} />
            {fieldErrors.usage_limit && <span className={accountStyles.fieldError}>{fieldErrors.usage_limit}</span>}
          </div>
          <div className={`${accountStyles.field} ${fieldErrors.per_user_limit ? accountStyles.fieldInvalid : ''}`}>
            <label htmlFor="v-per-user">Uses per customer</label>
            <input id="v-per-user" type="number" value={form.per_user_limit} onChange={(e) => setField('per_user_limit', e.target.value)} />
            {fieldErrors.per_user_limit && <span className={accountStyles.fieldError}>{fieldErrors.per_user_limit}</span>}
          </div>
          <div className={`${accountStyles.field} ${fieldErrors.expires_in_days ? accountStyles.fieldInvalid : ''}`}>
            <label htmlFor="v-days">Valid for (days)</label>
            <input id="v-days" type="number" value={form.expires_in_days} onChange={(e) => setField('expires_in_days', e.target.value)} />
            {fieldErrors.expires_in_days && <span className={accountStyles.fieldError}>{fieldErrors.expires_in_days}</span>}
          </div>
          <div className={accountStyles.formActions}>
            <button type="submit" className={`${orderStyles.btn} ${orderStyles.btnPrimary}`} disabled={saving}>
              {saving ? 'Creating…' : 'Create voucher'}
            </button>
            <button type="button" className={orderStyles.btn} onClick={() => setFormOpen(false)} disabled={saving}>Cancel</button>
          </div>
        </form>
      )}

      {loading ? (
        <p className={orderStyles.empty} role="status">Loading vouchers…</p>
      ) : vouchers.length === 0 ? (
        <p className={orderStyles.empty}>No vouchers yet.</p>
      ) : (
        vouchers.map((v) => (
          <div key={v.id} className={styles.stockRow}>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className={orderStyles.title}>
                <code>{v.code}</code>
                <span className={`${orderStyles.badge} ${v.scope === 'PLATFORM' ? orderStyles.blue : orderStyles.amber}`}>{v.scope}</span>
                {v.is_flash_coupon && <span className={`${orderStyles.badge} ${orderStyles.flash}`}>Flash</span>}
                <span className={`${orderStyles.badge} ${v.is_active ? orderStyles.green : orderStyles.red}`}>
                  {v.is_active ? 'Active' : 'Paused'}
                </span>
              </div>
              <div className={orderStyles.meta}>
                {v.title} · {describeVoucher(v)} · min {formatVnd(v.min_order_amount)}
              </div>
              <div className={orderStyles.meta}>
                Used {v.used_count} · Reserved {v.reserved_count} · Left {v.remaining_uses}/{v.usage_limit} · Expires {new Date(v.expires_at).toLocaleDateString()}
              </div>
            </div>
            <button type="button" className={orderStyles.btn} disabled={busyId === v.id} onClick={() => toggle(v)}>
              {busyId === v.id ? 'Updating…' : v.is_active ? 'Pause' : 'Activate'}
            </button>
          </div>
        ))
      )}
    </section>
  );
}
