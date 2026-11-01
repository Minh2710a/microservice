'use client';

import { useCallback, useEffect, useState } from 'react';
import api from '@/lib/axios';
import { getErrorMessage } from '@/lib/format';
import styles from './account.module.css';

const LABELS = [
  { value: 'home', text: 'Home' },
  { value: 'company', text: 'Company' },
  { value: 'other', text: 'Other' },
];

const EMPTY_FORM = {
  label: 'home',
  recipient_name: '',
  phone: '',
  address_line: '',
  ward: '',
  district: '',
  city: '',
  postal_code: '',
  country: 'Vietnam',
  is_default: false,
};

const labelText = (value) => LABELS.find((l) => l.value === value)?.text || value;

export default function AddressesPanel() {
  const [addresses, setAddresses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/api/auth/addresses');
      setAddresses(data.addresses || []);
      setError('');
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to load your addresses.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFieldErrors({});
    setSuccess('');
    setFormOpen(true);
  };

  const openEdit = (address) => {
    setEditingId(address.id);
    setForm({
      label: address.label,
      recipient_name: address.recipient_name,
      phone: address.phone,
      address_line: address.address_line,
      ward: address.ward || '',
      district: address.district || '',
      city: address.city,
      postal_code: address.postal_code || '',
      country: address.country,
      is_default: address.is_default,
    });
    setFieldErrors({});
    setSuccess('');
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditingId(null);
    setFieldErrors({});
  };

  const setField = (name, value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    if (fieldErrors[name]) setFieldErrors((prev) => ({ ...prev, [name]: null }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      if (editingId) {
        await api.put(`/api/auth/addresses/${editingId}`, form);
        setSuccess('Address updated.');
      } else {
        await api.post('/api/auth/addresses', form);
        setSuccess('Address added.');
      }
      closeForm();
      await load();
    } catch (err) {
      if (err.response?.data?.errors) {
        setFieldErrors(err.response.data.errors);
      } else {
        setError(getErrorMessage(err));
      }
    } finally {
      setSaving(false);
    }
  };

  const makeDefault = async (address) => {
    setBusyId(address.id);
    setSuccess('');
    try {
      await api.post(`/api/auth/addresses/${address.id}/default`);
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (address) => {
    if (!window.confirm(`Delete the address for ${address.recipient_name}?`)) return;
    setBusyId(address.id);
    setSuccess('');
    try {
      await api.delete(`/api/auth/addresses/${address.id}`);
      setSuccess('Address deleted.');
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const renderField = (name, label, props = {}) => (
    <div className={`${styles.field} ${props.full ? styles.fieldFull : ''} ${fieldErrors[name] ? styles.fieldInvalid : ''}`}>
      <label htmlFor={`addr-${name}`}>{label}</label>
      <input
        id={`addr-${name}`}
        value={form[name]}
        onChange={(e) => setField(name, e.target.value)}
        autoComplete="off"
        {...props.input}
      />
      {fieldErrors[name] && <span className={styles.fieldError}>{fieldErrors[name]}</span>}
    </div>
  );

  return (
    <section className={styles.section} aria-labelledby="addresses-heading">
      <div className={styles.sectionHeader}>
        <div>
          <h2 id="addresses-heading">Address book</h2>
          <p className={styles.sectionHint}>
            Save several delivery addresses (home, company…) and pick a default one for checkout.
          </p>
        </div>
        {!formOpen && (
          <button type="button" className={`${styles.btn} ${styles.btnPrimary}`} onClick={openCreate}>
            + Add address
          </button>
        )}
      </div>

      {error && <div className={`${styles.notice} ${styles.noticeError}`} role="alert">{error}</div>}
      {success && <div className={`${styles.notice} ${styles.noticeSuccess}`} role="status">{success}</div>}

      {formOpen && (
        <form className={styles.form} onSubmit={handleSubmit} noValidate>
          <div className={`${styles.field} ${fieldErrors.label ? styles.fieldInvalid : ''}`}>
            <label htmlFor="addr-label">Address type</label>
            <select id="addr-label" value={form.label} onChange={(e) => setField('label', e.target.value)}>
              {LABELS.map((l) => (
                <option key={l.value} value={l.value}>{l.text}</option>
              ))}
            </select>
            {fieldErrors.label && <span className={styles.fieldError}>{fieldErrors.label}</span>}
          </div>
          {renderField('recipient_name', 'Recipient name', { input: { autoComplete: 'name' } })}
          {renderField('phone', 'Phone number', { input: { type: 'tel', autoComplete: 'tel' } })}
          {renderField('country', 'Country')}
          {renderField('address_line', 'Street address', { full: true })}
          {renderField('ward', 'Ward (optional)')}
          {renderField('district', 'District (optional)')}
          {renderField('city', 'City / Province')}
          {renderField('postal_code', 'Postal code (optional)')}
          <div className={`${styles.field} ${styles.checkbox} ${styles.fieldFull}`}>
            <input
              id="addr-is_default"
              type="checkbox"
              checked={form.is_default}
              onChange={(e) => setField('is_default', e.target.checked)}
            />
            <label htmlFor="addr-is_default">Use as my default address</label>
          </div>
          <div className={styles.formActions}>
            <button type="submit" className={`${styles.btn} ${styles.btnPrimary}`} disabled={saving}>
              {saving ? 'Saving…' : editingId ? 'Save changes' : 'Add address'}
            </button>
            <button type="button" className={styles.btn} onClick={closeForm} disabled={saving}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <p className={styles.empty} role="status">Loading addresses…</p>
      ) : addresses.length === 0 ? (
        <p className={styles.empty}>You have no saved addresses yet.</p>
      ) : (
        <ul className={styles.list}>
          {addresses.map((address) => (
            <li key={address.id} className={styles.row}>
              <div className={styles.rowMain}>
                <div className={styles.rowTitle}>
                  {address.recipient_name}
                  <span className={styles.badge}>{labelText(address.label)}</span>
                  {address.is_default && <span className={`${styles.badge} ${styles.badgeGreen}`}>Default</span>}
                </div>
                <div className={styles.rowMeta}>
                  {[address.address_line, address.ward, address.district, address.city, address.postal_code, address.country]
                    .filter(Boolean)
                    .join(', ')}
                </div>
                <div className={styles.rowMeta}>Phone: {address.phone}</div>
              </div>
              <div className={styles.rowActions}>
                {!address.is_default && (
                  <button type="button" className={styles.btn} onClick={() => makeDefault(address)} disabled={busyId !== null}>
                    Set as default
                  </button>
                )}
                <button type="button" className={styles.btn} onClick={() => openEdit(address)} disabled={busyId !== null}>
                  Edit
                </button>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnDanger}`}
                  onClick={() => remove(address)}
                  disabled={busyId !== null}
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

