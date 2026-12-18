'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import PageShell from '@/components/orders/PageShell';
import orderStyles from '@/components/orders/orders.module.css';
import { writeCatalog } from '@/lib/catalog';

const actions = {
  category: {
    title: 'Create Category',
    method: 'POST',
    path: '/categories',
    body: { name: 'Tablets', parentId: null, attributeDefinitions: [{ key: 'screen_size', type: 'number', unit: 'inch', required: true }] },
  },
  product: {
    title: 'Create SPU (Product)',
    method: 'POST',
    path: '/products',
    body: { name: 'Silver Laptop', brand: 'Acme', description: '', categoryId: 'CATEGORY_ID', specs: [{ key: 'ram', value: 16 }], variationAxes: [{ key: 'color', values: ['Silver', 'Black'] }] },
  },
  sku: {
    title: 'Create SKU (Variant)',
    method: 'POST',
    path: '/products/SPU_ID/skus',
    body: { barcode: 'LAPTOP-SILVER', inventorySkuId: 'sku-laptop-silver', attributes: [{ key: 'color', value: 'Silver' }] },
  },
  update: {
    title: 'Update SPU',
    method: 'PATCH',
    path: '/products/SPU_ID',
    body: { description: 'Updated description' },
  },
  deleteProduct: {
    title: 'Delete SPU (Product)',
    method: 'DELETE',
    path: '/products/SPU_ID',
    body: null,
  },
  seller: {
    title: 'Approve / Update Seller',
    method: 'PUT',
    path: '/sellers/AUTH_USER_ID',
    body: { name: 'My Store', reputation: 4.8, active: true },
  },
  offer: {
    title: 'Update My Offer (Buy Box)',
    method: 'PUT',
    path: '/skus/SKU_ID/offer',
    body: { priceMinor: 34990000, shippingMinor: 0, stock: 20, active: true },
  },
};

export default function ManageCatalogPage() {
  const { user, loading } = useAuth();
  const [action, setAction] = useState('offer');
  const [path, setPath] = useState(actions.offer.path);
  const [body, setBody] = useState(JSON.stringify(actions.offer.body, null, 2));
  const [output, setOutput] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [productId, setProductId] = useState('');
  const [file, setFile] = useState(null);

  const choices = user?.role === 'admin'
    ? Object.entries(actions).filter(([k]) => k !== 'offer')
    : [['offer', actions.offer]];

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setOutput(null);
    try {
      if (user.role === 'admin' && action === 'offer') throw new Error('Select an admin operation');
      const method = actions[action].method;
      if (method === 'DELETE' && !window.confirm(`Delete catalog resource at ${path}? This removes the SPU, SKUs, and offers.`)) {
        setBusy(false);
        return;
      }
      const payload = method === 'DELETE' ? undefined : JSON.parse(body);
      setOutput(await writeCatalog(method, path, payload));
    } catch (err) {
      setError(err.response?.data ? JSON.stringify(err.response.data, null, 2) : err.message);
    } finally {
      setBusy(false);
    }
  }

  async function upload(event) {
    event.preventDefault();
    if (!file) return;
    setBusy(true);
    setError('');
    setOutput(null);
    try {
      const target = `/products/${productId}`;
      const signed = await writeCatalog('POST', `${target}/uploads`, { contentType: file.type, size: file.size });
      // Direct browser -> Cloudflare R2 PUT using Presigned URL (no auth JWT sent to bucket)
      const response = await fetch(signed.uploadUrl, { method: 'PUT', headers: signed.headers, body: file });
      if (!response.ok) throw new Error('R2 upload failed; check bucket CORS or request a new presigned URL');
      setOutput(await writeCatalog('POST', `${target}/media`, { ticketId: signed.ticketId }));
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <PageShell active="seller" breadcrumb="Seller Central / Manage Catalog" title="Catalog & R2 Media Management">
      {loading ? (
        <p className="muted" role="status">Checking session…</p>
      ) : !user ? (
        <section className={orderStyles.card}>
          <p><Link href="/signin?redirect=/catalog/manage" className="text-link">Sign in to continue →</Link></p>
        </section>
      ) : !['admin', 'seller'].includes(user.role) ? (
        <section className={orderStyles.card}>
          <p>Admin or Seller role is required to manage the catalog.</p>
        </section>
      ) : (
        <div className={orderStyles.stack}>
          <section className={orderStyles.card}>
            <div className={orderStyles.cardHeader}>
              <div>
                <h2>Catalog API Console</h2>
                <p className={orderStyles.hint}>
                  Role: <strong>{user.role}</strong> · Account ID: <code>{user.id}</code>
                </p>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <Link href="/seller" className={orderStyles.btn} style={{ padding: '7px 14px', fontSize: 12 }}>
                  ← Seller Central
                </Link>
                <Link href="/products" className={orderStyles.btn} style={{ padding: '7px 14px', fontSize: 12 }}>
                  Browse Catalog →
                </Link>
              </div>
            </div>

            <form onSubmit={submit} className={orderStyles.stack} style={{ marginTop: 14 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600 }}>
                Operation
                <select
                  className={orderStyles.select}
                  style={{ margin: 0 }}
                  value={action === 'offer' && user.role === 'admin' ? '' : action}
                  onChange={(e) => {
                    const a = actions[e.target.value];
                    setAction(e.target.value);
                    setPath(a.path);
                    setBody(a.body ? JSON.stringify(a.body, null, 2) : '');
                  }}
                >
                  {user.role === 'admin' && <option value="" disabled>Choose an admin operation</option>}
                  {choices.map(([k, a]) => <option value={k} key={k}>{a.title}</option>)}
                </select>
              </label>

              <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 1, fontSize: 12, fontWeight: 600 }}>
                  Endpoint path (replace IDs)
                  <input
                    value={path}
                    onChange={(e) => setPath(e.target.value)}
                    required
                    style={{ padding: '9px 14px', borderRadius: 12, border: '1px solid rgba(148,163,184,0.45)', background: 'rgba(255,255,255,0.8)', fontSize: 13 }}
                  />
                </label>
                <span className={orderStyles.badge} style={{ padding: '9px 14px' }}>{actions[action].method}</span>
              </div>

              {actions[action].method !== 'DELETE' && (
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600 }}>
                  JSON Payload
                  <textarea
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    required
                    style={{ minHeight: 150, padding: 12, borderRadius: 14, border: '1px solid rgba(148,163,184,0.45)', background: 'rgba(255,255,255,0.85)', fontFamily: 'monospace', fontSize: 13 }}
                  />
                </label>
              )}
              <p className={orderStyles.hint}>
                Default currency is VND (e.g. <code>34990000</code> = 34.990.000 ₫). Specs are validated against the selected category&apos;s attribute definitions.
              </p>
              <div>
                <button
                  type="submit"
                  className={`${orderStyles.btn} ${actions[action].method === 'DELETE' ? orderStyles.btnDanger : orderStyles.btnPrimary}`}
                  disabled={busy || (user.role === 'admin' && action === 'offer')}
                >
                  {busy ? 'Processing…' : actions[action].method === 'DELETE' ? '🗑 Delete Product' : 'Save changes'}
                </button>
              </div>
            </form>
          </section>

          {user.role === 'admin' && (
            <section className={orderStyles.card}>
              <h2 style={{ marginBottom: 4 }}>Direct Media Upload (Cloudflare R2 Presigned URL)</h2>
              <p className={orderStyles.hint} style={{ marginBottom: 14 }}>
                Requests a 60-second Presigned PUT URL from catalog-service, uploads directly from browser to R2, then confirms metadata.
              </p>
              <form onSubmit={upload} style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: '1 1 260px', fontSize: 12, fontWeight: 600 }}>
                  SPU ID
                  <input
                    value={productId}
                    onChange={(e) => setProductId(e.target.value)}
                    placeholder="20000000-0000-4000-8000-000000000001"
                    required
                    style={{ padding: '9px 14px', borderRadius: 12, border: '1px solid rgba(148,163,184,0.45)', background: 'rgba(255,255,255,0.8)', fontSize: 13 }}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: '1 1 240px', fontSize: 12, fontWeight: 600 }}>
                  Image / Video (max 50 MiB)
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                    onChange={(e) => setFile(e.target.files[0] || null)}
                    required
                  />
                </label>
                <button type="submit" className={`${orderStyles.btn} ${orderStyles.btnPrimary}`} disabled={busy}>
                  Upload &amp; Confirm
                </button>
              </form>
            </section>
          )}

          {busy && <p className="muted" role="status">Processing…</p>}
          {error && (
            <pre role="alert" className={`${orderStyles.notice} ${orderStyles.noticeError}`} style={{ whiteSpace: 'pre-wrap' }}>
              {error}
            </pre>
          )}
          {output && (
            <pre role="status" className={`${orderStyles.notice} ${orderStyles.noticeSuccess}`} style={{ whiteSpace: 'pre-wrap', overflowX: 'auto' }}>
              {JSON.stringify(output, null, 2)}
            </pre>
          )}
        </div>
      )}
    </PageShell>
  );
}
