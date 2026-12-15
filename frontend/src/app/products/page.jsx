'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import PageShell from '@/components/orders/PageShell';
import orderStyles from '@/components/orders/orders.module.css';
import { readCatalog } from '@/lib/catalog';

export default function ProductsPage() {
  const { user } = useAuth();
  const isStaff = ['admin', 'seller'].includes(user?.role);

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
    readCatalog('/categories', controller.signal)
      .then((data) => setCategories(data.categories || []))
      .catch((err) => {
        if (err.name !== 'AbortError') setError(err.message);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    readCatalog(`/products?limit=12&page=${page}${filter}`, controller.signal)
      .then((data) => {
        setProducts(data.products || []);
        setError('');
      })
      .catch((err) => {
        if (err.name !== 'AbortError') setError(err.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [filter, page]);

  function search(event) {
    event.preventDefault();
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim());
    if (categoryId) params.set('categoryId', categoryId);
    if (specs.trim()) params.set('specs', specs.trim());
    setLoading(true);
    setPage(1);
    const next = params.toString() ? `&${params}` : '';
    if (next === filter && page === 1) setLoading(false);
    setFilter(next);
  }

  return (
    <PageShell active="catalog" breadcrumb="Catalog" title="Product Catalog · SPUs & Buy Box">
      <div className={orderStyles.stack}>
        <section className={orderStyles.card}>
          <div className={orderStyles.cardHeader}>
            <div>
              <h2>Browse by category tree &amp; dynamic specs</h2>
              <p className={orderStyles.hint}>
                Selecting a parent category queries all descendant subcategories via MongoDB Materialized Paths.
              </p>
            </div>
            {isStaff && (
              <Link href="/catalog/manage" className={`${orderStyles.btn} ${orderStyles.btnPrimary}`}>
                Manage Catalog &amp; R2 Media →
              </Link>
            )}
          </div>

          <form
            onSubmit={search}
            style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end', marginTop: 14 }}
          >
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: '1 1 200px', fontSize: 12, fontWeight: 600 }}>
              Search name or brand
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="iPhone, MacBook, Sony, Lindt…"
                style={{ padding: '9px 14px', borderRadius: 9999, border: '1px solid rgba(148,163,184,0.45)', background: 'rgba(255,255,255,0.8)', fontSize: 13 }}
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: '1 1 200px', fontSize: 12, fontWeight: 600 }}>
              Category tree
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className={orderStyles.select}
                style={{ margin: 0 }}
              >
                <option value="">All categories</option>
                {categories.map((c) => (
                  <option key={c._id} value={c._id}>
                    {'— '.repeat(c.depth)}{c.name}
                  </option>
                ))}
              </select>
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: '1 1 220px', fontSize: 12, fontWeight: 600 }}>
              Specs filter (JSON)
              <input
                value={specs}
                onChange={(e) => setSpecs(e.target.value)}
                placeholder='{"ram":{"min":16}}'
                style={{ padding: '9px 14px', borderRadius: 9999, border: '1px solid rgba(148,163,184,0.45)', background: 'rgba(255,255,255,0.8)', fontSize: 13 }}
              />
            </label>

            <button type="submit" className={`${orderStyles.btn} ${orderStyles.btnPrimary}`}>
              Filter catalog
            </button>
          </form>
        </section>

        {error && <div role="alert" className={`${orderStyles.notice} ${orderStyles.noticeError}`}>{error}</div>}

        {loading ? (
          <p className="muted" role="status">Loading catalog…</p>
        ) : products.length === 0 ? (
          <section className={orderStyles.card}>
            <p className={orderStyles.empty}>No products matched your filter. Try clearing the filters or running catalog seed.</p>
          </section>
        ) : (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 20 }}>
              {products.map((p) => {
                const cover = p.media?.find((m) => m.type?.startsWith('image/'))?.url;
                return (
                  <article
                    key={p._id}
                    className={orderStyles.card}
                    style={{ padding: 20, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 14 }}
                  >
                    <div>
                      <Link
                        href={`/catalog/${p._id}`}
                        style={{
                          display: 'block',
                          aspectRatio: '4 / 3',
                          borderRadius: 18,
                          overflow: 'hidden',
                          marginBottom: 14,
                          background: 'linear-gradient(135deg, rgba(255,255,255,0.65), rgba(226,232,240,0.45))',
                          border: '1px solid rgba(255,255,255,0.85)',
                        }}
                      >
                        {cover ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={cover} alt={p.name} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                        ) : (
                          <div style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', color: '#64748b', fontSize: 13 }}>
                            No image yet
                          </div>
                        )}
                      </Link>

                      <span className={orderStyles.badge}>{p.brand}</span>
                      <h2 style={{ fontSize: 17, marginTop: 8 }}>
                        <Link href={`/catalog/${p._id}`} style={{ color: '#0f172a' }}>{p.name}</Link>
                      </h2>
                      <p className={orderStyles.hint} style={{ marginTop: 4 }}>
                        {(p.variationAxes || []).map((a) => `${a.values.length} ${a.key}`).join(' · ') || 'Single variant'}
                      </p>
                      {p.specs?.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
                          {p.specs.slice(0, 3).map((s) => (
                            <span key={s.key} className={orderStyles.badge} style={{ fontSize: 11 }}>
                              {s.key}: {String(s.value)}{s.unit ? ` ${s.unit}` : ''}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <Link href={`/catalog/${p._id}`} className={`${orderStyles.btn} ${orderStyles.btnPrimary}`} style={{ textAlign: 'center' }}>
                      Select variants &amp; Buy Box →
                    </Link>
                  </article>
                );
              })}
            </div>

            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 12 }}>
              <button
                type="button"
                className={orderStyles.btn}
                disabled={page === 1}
                onClick={() => {
                  setLoading(true);
                  setPage((p) => p - 1);
                }}
              >
                ← Previous
              </button>
              <span className={orderStyles.hint}>Page {page}</span>
              <button
                type="button"
                className={orderStyles.btn}
                disabled={products.length < 12}
                onClick={() => {
                  setLoading(true);
                  setPage((p) => p + 1);
                }}
              >
                Next →
              </button>
            </div>
          </>
        )}
      </div>
    </PageShell>
  );
}
