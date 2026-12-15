'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import CatalogShell from '@/components/CatalogShell';
import styles from '@/components/catalog.module.css';
import { writeCatalog } from '@/lib/catalog';
const actions = {
  category: { title: 'Tạo danh mục', method: 'POST', path: '/categories', body: { name: 'Laptops', parentId: null, attributeDefinitions: [{ key: 'ram', type: 'number', unit: 'GB', required: true }] } },
  product: { title: 'Tạo SPU', method: 'POST', path: '/products', body: { name: 'Demo Laptop', brand: 'Demo', description: '', categoryId: 'CATEGORY_ID', specs: [{ key: 'ram', value: 16 }], variationAxes: [{ key: 'color', values: ['Silver','Black'] }] } },
  sku: { title: 'Tạo SKU', method: 'POST', path: '/products/SPU_ID/skus', body: { barcode: 'LAPTOP-SILVER', attributes: [{ key: 'color', value: 'Silver' }] } },
  update: { title: 'Cập nhật SPU', method: 'PATCH', path: '/products/SPU_ID', body: { description: 'Mô tả mới' } },
  seller: { title: 'Duyệt / cập nhật seller', method: 'PUT', path: '/sellers/AUTH_USER_ID', body: { name: 'My Store', reputation: 4.5, active: true } },
  offer: { title: 'Cập nhật offer của tôi', method: 'PUT', path: '/skus/SKU_ID/offer', body: { priceMinor: 119900, shippingMinor: 0, stock: 20, active: true } },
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
  const choices = user?.role === 'admin' ? Object.entries(actions).filter(([k]) => k !== 'offer') : [['offer', actions.offer]];
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError(''); setOutput(null);
    try {
      if (user.role === 'admin' && action === 'offer') throw new Error('Chọn một thao tác dành cho admin');
      setOutput(await writeCatalog(actions[action].method, path, JSON.parse(body)));
    } catch (err) { setError(err.response?.data ? JSON.stringify(err.response.data, null, 2) : err.message); }
    finally { setBusy(false); }
  }
  async function upload(event) {
    event.preventDefault(); if (!file) return;
    setBusy(true); setError(''); setOutput(null);
    try {
      const target = `/products/${productId}`;
      const signed = await writeCatalog('POST', `${target}/uploads`, { contentType: file.type, size: file.size });
      // Direct browser -> R2; do not use the auth Axios instance for signed URLs.
      const response = await fetch(signed.uploadUrl, { method: 'PUT', headers: signed.headers, body: file });
      if (!response.ok) throw new Error('Upload R2 thất bại; kiểm tra CORS hoặc xin URL mới');
      setOutput(await writeCatalog('POST', `${target}/media`, { ticketId: signed.ticketId }));
    } catch (err) { setError(err.response?.data?.message || err.message); }
    finally { setBusy(false); }
  }
  return <CatalogShell><h1>Quản lý catalog</h1>
    {loading ? <p>Đang kiểm tra phiên đăng nhập…</p> : !user ? <p><Link href="/signin">Đăng nhập để tiếp tục</Link></p> : !['admin','seller'].includes(user.role) ? <p>Tài khoản cần quyền admin hoặc seller.</p> : <>
      <p>Vai trò hiện tại: <strong>{user.role}</strong>. ID tài khoản: {user.id}</p>
      <form onSubmit={submit} className={styles.card}>
        <label className={styles.field}>Thao tác<select value={action === 'offer' && user.role === 'admin' ? '' : action} onChange={e => { const a = actions[e.target.value]; setAction(e.target.value); setPath(a.path); setBody(JSON.stringify(a.body, null, 2)); }}>
          {user.role === 'admin' && <option value="" disabled>Chọn thao tác</option>}{choices.map(([k,a]) => <option value={k} key={k}>{a.title}</option>)}
        </select></label>
        <div className={styles.filters}><label className={styles.field}>Đường dẫn (thay các ID)<input value={path} onChange={e => setPath(e.target.value)} required /></label><strong>{actions[action].method}</strong></div>
        <label className={styles.field}>Dữ liệu JSON<textarea className={styles.editor} value={body} onChange={e => setBody(e.target.value)} required /></label>
        <p className={styles.muted}>Giá sử dụng đơn vị cent USD: 119900 = $1,199.00. Danh mục quy định kiểu dữ liệu của thông số.</p>
        <button disabled={busy || (user.role === 'admin' && action === 'offer')}>Lưu</button>
      </form>
      {user.role === 'admin' && <form onSubmit={upload} className={styles.filters}>
        <label className={styles.field}>SPU ID cần thêm ảnh/video<input value={productId} onChange={e => setProductId(e.target.value)} required /></label>
        <label className={styles.field}>Ảnh/video (tối đa 50 MiB)<input type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" onChange={e => setFile(e.target.files[0] || null)} required /></label>
        <button disabled={busy}>Upload và lưu</button>
      </form>}
      {busy && <p role="status">Đang xử lý…</p>}
      {error && <pre role="alert" className={styles.error} style={{ whiteSpace: 'pre-wrap' }}>{error}</pre>}
      {output && <pre role="status" className={styles.output}>{JSON.stringify(output, null, 2)}</pre>}
    </>}
  </CatalogShell>;
}
