'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { inventoryApi } from '@/lib/servicesApi';
import { useUserCart } from '@/lib/cartStore';
import { formatVnd, getErrorMessage } from '@/lib/format';
import AmazonLogo from '@/components/AmazonLogo';
import NotificationBell from '@/components/notifications/NotificationBell';
import orderStyles from '@/components/orders/orders.module.css';

const CATEGORIES = [
  { id: 'all', label: 'All Products', icon: '✦' },
  { id: 'apple', label: 'Apple', icon: '' },
  { id: 'chocolate', label: 'Chocolate', icon: '🍫' },
  { id: 'drinks', label: 'Drinks', icon: '🥤' },
  { id: 'more', label: 'Electronics & More', icon: '🎧' },
];

function classifySku(sku) {
  if (sku.sku_id.startsWith('sku-choco-') || sku.seller_name.toLowerCase().includes('chocolate')) return 'chocolate';
  if (sku.sku_id.startsWith('sku-drink-') || sku.seller_name.toLowerCase().includes('beverage')) return 'drinks';
  if (sku.seller_name.toLowerCase().includes('apple')) return 'apple';
  return 'more';
}

const CAT_ICON = { apple: '', chocolate: '🍫', drinks: '🥤', more: '🎧' };
const CAT_LABEL = { apple: 'Apple', chocolate: 'Chocolate', drinks: 'Drinks', more: 'Electronics' };

export default function HomePage() {
  const router = useRouter();
  const { user, loading: authLoading, signout } = useAuth();
  const { cart, totalCount, addItem } = useUserCart(user?.id);

  const [skus, setSkus] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');
  const [justAdded, setJustAdded] = useState('');

  useEffect(() => {
    if (!user) {
      setSkus([]);
      setError('');
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    inventoryApi
      .get('/api/inventory/skus')
      .then(({ data }) => {
        if (!cancelled) {
          setSkus(data.skus || []);
          setError('');
        }
      })
      .catch((err) => {
        if (!cancelled) setError(getErrorMessage(err, 'Unable to load products. Is inventory-service (:4008) running?'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return skus.filter((sku) => {
      const cat = classifySku(sku);
      if (category !== 'all' && cat !== category) return false;
      if (!q) return true;
      return (
        sku.product_title.toLowerCase().includes(q) ||
        (sku.variant_label || '').toLowerCase().includes(q) ||
        sku.seller_name.toLowerCase().includes(q)
      );
    });
  }, [skus, category, query]);

  const handleAdd = (sku) => {
    if (!user) {
      router.push('/signin?redirect=/');
      return;
    }
    addItem(sku.sku_id, 1, sku.available_stock);
    setJustAdded(sku.sku_id);
    setTimeout(() => setJustAdded((cur) => (cur === sku.sku_id ? '' : cur)), 1200);
  };

  return (
    <div className="site">
      <header className="site-header">
        <div className="header-inner">
          <Link href="/" className="brand" style={{ textDecoration: 'none' }}>
            <AmazonLogo width={110} height={34} />
          </Link>
          <nav aria-label="Main navigation">
            <Link href="/" aria-current="page">Home</Link>
            <Link href="/search">Search</Link>
            <Link href="/cart">Cart</Link>
            <Link href="/checkout">Checkout{totalCount > 0 ? ` (${totalCount})` : ''}</Link>
            <Link href="/orders">Orders</Link>
            <Link href="/seller">Seller Central</Link>
            <Link href="/account">Your account</Link>
          </nav>
          {user && <NotificationBell />}
          {authLoading ? (
            <span className="header-note" role="status">Checking session…</span>
          ) : user ? (
            <button className="header-button" onClick={signout}>Sign out ↗</button>
          ) : (
            <Link className="header-button" href="/signin">Sign in ↗</Link>
          )}
        </div>
      </header>

      <main className="dashboard">
        {authLoading ? (
          <p className="muted" role="status" style={{ textAlign: 'center', marginTop: 48 }}>Checking session…</p>
        ) : !user ? (
          <section className="hero" style={{ minHeight: 'auto', gridTemplateColumns: '1fr', maxWidth: 520, margin: '48px auto' }}>
            <div className="hero-copy" style={{ padding: '36px 40px', textAlign: 'center' }}>
              <h1 style={{ fontSize: 32, margin: '0 0 10px' }}>Sign in to continue</h1>
              <p className="hero-description" style={{ margin: '0 auto' }}>
                Sign in to your account or create a new one.
              </p>
              <div className="button-row" style={{ justifyContent: 'center' }}>
                <Link className="button primary" href="/signin">Sign in →</Link>
                <Link className="button secondary" href="/signup">Sign up</Link>
              </div>
            </div>
          </section>
        ) : (
          <>
            {/* Compact Liquid Glass Storefront Banner */}
            <section className="hero" style={{ minHeight: 'auto', gridTemplateColumns: '1fr', marginBottom: 24 }}>
              <div className="hero-copy" style={{ padding: '30px 36px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
                  <div>
                    <p className="eyebrow">AMAZON STOREFRONT · LIVE INVENTORY</p>
                    <h1 style={{ fontSize: 36, margin: '8px 0 6px' }}>
                      Welcome back, {user.full_name}
                    </h1>
                    <p className="hero-description" style={{ maxWidth: 560 }}>
                      Add products to your cart below, then head to Checkout to stack vouchers and split orders automatically by seller.
                    </p>
                  </div>
                  <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                    <Link className="button primary" href="/checkout">
                      Go to Checkout{totalCount > 0 ? ` (${totalCount})` : ''} →
                    </Link>
                  </div>
                </div>

                {/* Search & Category Filter Pills */}
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginTop: 22 }}>
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search Apple, Lindt, Matcha, Sony…"
                    aria-label="Search products"
                    style={{
                      flex: '1 1 240px',
                      maxWidth: 340,
                      padding: '10px 18px',
                      borderRadius: 9999,
                      border: '1px solid rgba(255, 255, 255, 0.85)',
                      background: 'rgba(255, 255, 255, 0.78)',
                      backdropFilter: 'blur(12px)',
                      fontSize: 13,
                      outline: 'none',
                    }}
                  />
                  {CATEGORIES.map((c) => {
                    const active = category === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setCategory(c.id)}
                        className={active ? `${orderStyles.btn} ${orderStyles.btnPrimary}` : orderStyles.btn}
                        style={{ padding: '8px 16px', fontSize: 12 }}
                      >
                        {c.icon} {c.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {error && <div className={`${orderStyles.notice} ${orderStyles.noticeError}`} role="alert">{error}</div>}

            {loading ? (
              <p className="muted" role="status">Loading product catalog…</p>
            ) : filtered.length === 0 ? (
              <section className={orderStyles.card}>
                <p className={orderStyles.empty}>No products matched your filter. Try clearing the search box.</p>
              </section>
            ) : (
              <section
                aria-label="Product catalog"
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
                  gap: 20,
                }}
              >
                {filtered.map((sku) => {
                  const cat = classifySku(sku);
                  const soldOut = sku.available_stock <= 0;
                  const inCart = cart[sku.sku_id] || 0;
                  const addedFlash = justAdded === sku.sku_id;
                  return (
                    <article
                      key={sku.sku_id}
                      className={orderStyles.card}
                      style={{
                        padding: '22px 22px 20px',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        gap: 14,
                      }}
                    >
                      <div>
                        <Link
                          href={`/products/${sku.spu_id}`}
                          style={{
                            display: 'block',
                            position: 'relative',
                            width: '100%',
                            aspectRatio: '4 / 3',
                            borderRadius: 20,
                            overflow: 'hidden',
                            marginBottom: 14,
                            background: 'linear-gradient(135deg, rgba(255,255,255,0.65), rgba(226,232,240,0.45))',
                            border: '1px solid rgba(255, 255, 255, 0.85)',
                          }}
                        >
                          {sku.thumbnail_url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={sku.thumbnail_url}
                              alt={sku.product_title}
                              loading="lazy"
                              style={{
                                width: '100%',
                                height: '100%',
                                objectFit: 'cover',
                                display: 'block',
                                transition: 'transform 0.4s cubic-bezier(0.22, 1, 0.36, 1)',
                              }}
                              onMouseEnter={(e) => { e.currentTarget.style.transform = 'scale(1.06)'; }}
                              onMouseLeave={(e) => { e.currentTarget.style.transform = 'scale(1)'; }}
                            />
                          ) : (
                            <div style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', fontSize: 40 }}>
                              {CAT_ICON[cat]}
                            </div>
                          )}
                        </Link>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                          <span className={orderStyles.badge}>
                            {CAT_ICON[cat]} {CAT_LABEL[cat]}
                          </span>
                          {sku.is_flash_sale ? (
                            <span className={`${orderStyles.badge} ${orderStyles.flash}`}>⚡ Flash Sale</span>
                          ) : soldOut ? (
                            <span className={`${orderStyles.badge} ${orderStyles.red}`}>Sold out</span>
                          ) : (
                            <span className={`${orderStyles.badge} ${orderStyles.green}`}>{sku.available_stock} in stock</span>
                          )}
                        </div>

                        <h2 style={{ fontSize: 16, lineHeight: 1.3 }}>
                          <Link href={`/products/${sku.spu_id}`} style={{ color: '#0f172a' }}>
                            {sku.product_title}
                          </Link>
                        </h2>
                        <p className={orderStyles.meta} style={{ marginTop: 4 }}>{sku.variant_label}</p>
                        <p className={orderStyles.hint} style={{ marginTop: 4 }}>Sold by {sku.seller_name}</p>
                      </div>

                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 12 }}>
                          <strong style={{ fontSize: 18, color: '#0f172a' }}>{formatVnd(sku.unit_price)}</strong>
                          {inCart > 0 && (
                            <span className={`${orderStyles.badge} ${orderStyles.blue}`}>In cart: {inCart}</span>
                          )}
                        </div>

                        <div style={{ display: 'flex', gap: 8 }}>
                          <button
                            type="button"
                            className={`${orderStyles.btn} ${orderStyles.btnPrimary}`}
                            style={{ flex: 1, padding: '9px 14px' }}
                            disabled={soldOut || inCart >= Math.min(10, sku.available_stock)}
                            onClick={() => handleAdd(sku)}
                          >
                            {soldOut
                              ? 'Out of stock'
                              : addedFlash
                                ? '✓ Added!'
                                : inCart > 0
                                  ? '+ Add 1 more'
                                  : 'Add to cart'}
                          </button>
                          <Link
                            href={`/products/${sku.spu_id}`}
                            className={orderStyles.btn}
                            style={{ padding: '9px 14px' }}
                            title="View reviews & Q&A"
                          >
                            Details
                          </Link>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </section>
            )}
          </>
        )}
      </main>

      <footer className="site-footer">
        <span>Amazon Clone</span>
        <span>Microservices Commerce</span>
      </footer>
    </div>
  );
}
