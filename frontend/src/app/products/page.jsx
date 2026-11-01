'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import CatalogShell from '@/components/CatalogShell';
import styles from '@/components/catalog.module.css';
import { readCatalog } from '@/lib/catalog';
export default function ProductsPage() {
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [query, setQuery] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [specs, setSpecs] = useState('');
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    readCatalog('/categories', controller.signal).then(data => setCategories(data.categories)).catch(err => { if (err.name !== 'AbortError') setError(err.message); });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    readCatalog(`/products?limit=12&page=${page}${filter}`, controller.signal)
      .then(data => { setProducts(data.products); setError(''); })
      .catch(err => { if (err.name !== 'AbortError') setError(err.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [filter, page]);
  function search(event) {
    event.preventDefault();
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim());
    if (categoryId) params.set('categoryId', categoryId);
    if (specs.trim()) params.set('specs', specs.trim());
    setLoading(true); setPage(1);
    const next = `&${params}`;
    if (next === filter && page === 1) setLoading(false);
    setFilter(next);
  }
  return <CatalogShell>
    <h1>Khám phá sản phẩm</h1><p>Chọn danh mục để xem cả sản phẩm trong các danh mục con.</p>
    <form className={styles.filters} onSubmit={search}>
      <label className={styles.field}>Tìm kiếm<input value={query} onChange={e => setQuery(e.target.value)} placeholder="Tên hoặc thương hiệu" /></label>
      <label className={styles.field}>Danh mục<select value={categoryId} onChange={e => setCategoryId(e.target.value)}><option value="">Tất cả</option>{categories.map(c => <option key={c._id} value={c._id}>{'— '.repeat(c.depth)}{c.name}</option>)}</select></label>
      <label className={styles.field}>Thông số (JSON)<input value={specs} onChange={e => setSpecs(e.target.value)} placeholder={'{"screen_size":{"min":6}}'} /></label>
      <button type="submit">Tìm sản phẩm</button>
    </form>
    {error && <div role="alert" className={styles.error}>{error}</div>}
    {loading ? <p role="status">Đang tải…</p> : <>
      {!error && products.length === 0 && <p>Không tìm thấy sản phẩm.</p>}
      <div className={styles.grid}>{products.map(p => <article key={p._id} className={styles.card}>
        {p.media?.find(m => m.type.startsWith('image/')) ?
          // eslint-disable-next-line @next/next/no-img-element
          <img className={styles.media} src={p.media.find(m => m.type.startsWith('image/')).url} alt={p.name} /> : <div className={styles.placeholder}>Chưa có ảnh</div>}
        <p className={styles.muted}>{p.brand}</p><h2><Link href={`/products/${p._id}`}>{p.name}</Link></h2>
        <p>{p.variationAxes.map(a => `${a.values.length} ${a.key}`).join(' · ') || 'Một phiên bản'}</p>
        <Link href={`/products/${p._id}`}>Chọn biến thể và xem giá →</Link>
      </article>)}</div>
      <div className={styles.actions}>
        <button disabled={page === 1} onClick={() => { setLoading(true); setPage(p => p - 1); }}>Trang trước</button>
        <span>Trang {page}</span><button disabled={products.length < 12} onClick={() => { setLoading(true); setPage(p => p + 1); }}>Trang sau</button>
      </div>
    </>}
  </CatalogShell>;
}
