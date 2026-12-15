'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/context/CartContext';
import { inventoryApi } from '@/lib/servicesApi';
import { fetchAutocomplete, fetchTrending, searchProducts } from '@/lib/searchApi';
import useDebounce from '@/hooks/useDebounce';
import { formatVnd, getErrorMessage } from '@/lib/format';
import AmazonLogo from '@/components/AmazonLogo';
import NotificationBell from '@/components/notifications/NotificationBell';
import orderStyles from '@/components/orders/orders.module.css';

const CATEGORIES = [
  { id: 'all', label: 'All Products', icon: '✦' },
  { id: 'apple', label: 'Apple', icon: '' },
  { id: 'laptop', label: 'Laptops', icon: '💻' },
  { id: 'chocolate', label: 'Chocolate', icon: '🍫' },
  { id: 'drinks', label: 'Drinks', icon: '🥤' },
  { id: 'more', label: 'Electronics & More', icon: '🎧' },
];

function classifySku(sku) {
  const id = (sku.sku_id || '').toLowerCase();
  const title = (sku.product_title || '').toLowerCase();
  const seller = (sku.seller_name || '').toLowerCase();
  if (id.startsWith('sku-choco-') || seller.includes('chocolate')) return 'chocolate';
  if (id.startsWith('sku-drink-') || seller.includes('beverage')) return 'drinks';
  if (id.startsWith('lap-') || title.includes('macbook') || title.includes('laptop')) return 'laptop';
  if (seller.includes('apple')) return 'apple';
  return 'more';
}

const CAT_ICON = { apple: '', laptop: '💻', chocolate: '🍫', drinks: '🥤', more: '🎧' };
const CAT_LABEL = { apple: 'Apple', laptop: 'Laptops', chocolate: 'Chocolate', drinks: 'Drinks', more: 'Electronics' };

const EMPTY_FACETS = { brand: [], ram: [], price: [] };

export default function HomePage() {
  const { user, loading: authLoading, signout } = useAuth();
  const { qtyBySku, totalCount, addItem, error: cartError } = useCart();

  // Live inventory catalog (authoritative stock + flash sale + seller info)
  const [skus, setSkus] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Category & search-service state (fuzzy search, autocomplete, trending, dynamic facets)
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const [trending, setTrending] = useState([]);
  const [selectedFacets, setSelectedFacets] = useState({ brand: [], ram: [], price: [] });
  const [facets, setFacets] = useState(EMPTY_FACETS);
  const [searchHits, setSearchHits] = useState(null); // null => fallback to inventory-service list
  const [searching, setSearching] = useState(false);

  const [justAdded, setJustAdded] = useState('');
  const debouncedQuery = useDebounce(query, 200);

  // 1. Load live SKUs from inventory-service (public storefront — works for guests too)
  useEffect(() => {
    let cancelled = false;
    inventoryApi
      .get('/api/inventory/skus')
      .then(({ data }) => {
        if (!cancelled) {
          setSkus(data.skus || []);
          setError('');
        }
      })
      .catch((err) => {
        if (!cancelled) setError(getErrorMessage(err, 'Unable to load products. Is inventory-service (:4004) running?'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // 2. Load Top 10 Trending Searches from search-service (Redis Sorted Set 24h)
  useEffect(() => {
    fetchTrending()
      .then((res) => setTrending((res.trending || []).map((t) => t.keyword)))
      .catch(() => setTrending([]));
  }, []);

  // 3. Debounced Autocomplete (200ms) from search-service
  useEffect(() => {
    const text = debouncedQuery.trim();
    if (text.length < 2) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    fetchAutocomplete(text)
      .then((res) => {
        if (!cancelled) setSuggestions(res.suggestions || []);
      })
      .catch(() => {
        if (!cancelled) setSuggestions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [debouncedQuery]);

  // 4. Full-Text + Fuzzy Search & Dynamic Facets from search-service
  const hasActiveFacets =
    selectedFacets.brand.length > 0 || selectedFacets.ram.length > 0 || selectedFacets.price.length > 0;

  useEffect(() => {
    const q = submittedQuery.trim();
    let cancelled = false;
    setSearching(true);

    searchProducts({
      q,
      brand: selectedFacets.brand.join(','),
      ram: selectedFacets.ram.join(','),
      price: selectedFacets.price.join(','),
      page: 1,
      limit: 50,
    })
      .then((res) => {
        if (cancelled) return;
        setFacets(res.facets || EMPTY_FACETS);
        setSearchHits(q || hasActiveFacets ? res.products || [] : null);
      })
      .catch(() => {
        // search-service offline -> fall back gracefully to inventory-service client-side filtering
        if (!cancelled) {
          setSearchHits(null);
          setFacets(EMPTY_FACETS);
        }
      })
      .finally(() => {
        if (!cancelled) setSearching(false);
      });

    return () => {
      cancelled = true;
    };
  }, [submittedQuery, selectedFacets, hasActiveFacets]);

  const skuById = useMemo(() => new Map(skus.map((s) => [s.sku_id, s])), [skus]);

  // Merge search-service hits with live inventory-service metadata (or fallback to client-side filter)
  const displayedSkus = useMemo(() => {
    let baseList;
    if (searchHits !== null) {
      baseList = searchHits.map((hit) => {
        const live = skuById.get(hit.sku);
        if (live) return live;
        return {
          sku_id: hit.sku,
          spu_id: hit.spuId || hit.productId || hit.sku,
          seller_name: hit.sellerName || hit.brand || 'Amazon Store',
          product_title: hit.name,
          variant_label: hit.variant || (hit.ram ? `${hit.ram} RAM` : hit.brand || ''),
          thumbnail_url: hit.thumbnailUrl || '',
          unit_price: Number(hit.price || 0),
          available_stock: 10,
          is_flash_sale: false,
        };
      });
    } else {
      const q = (submittedQuery || query).trim().toLowerCase();
      baseList = skus.filter((sku) => {
        if (!q) return true;
        return (
          sku.product_title.toLowerCase().includes(q) ||
          (sku.variant_label || '').toLowerCase().includes(q) ||
          sku.seller_name.toLowerCase().includes(q) ||
          sku.sku_id.toLowerCase().includes(q)
        );
      });
    }

    return baseList.filter((sku) => {
      if (category === 'all') return true;
      return classifySku(sku) === category;
    });
  }, [searchHits, skuById, skus, submittedQuery, query, category]);

  const toggleFacet = (field, value) => {
    setSelectedFacets((prev) => {
      const exists = prev[field].includes(value);
      return {
        ...prev,
        [field]: exists ? prev[field].filter((v) => v !== value) : [...prev[field], value],
      };
    });
  };

  const clearAllFilters = () => {
    setQuery('');
    setSubmittedQuery('');
    setCategory('all');
    setSelectedFacets({ brand: [], ram: [], price: [] });
  };

  const triggerSearch = (text) => {
    const clean = text.trim();
    setQuery(clean);
    setSubmittedQuery(clean);
    setSearchFocused(false);
  };

  const handleAdd = async (sku) => {
    const ok = await addItem(sku, 1);
    if (ok) {
      setJustAdded(sku.sku_id);
      setTimeout(() => setJustAdded((cur) => (cur === sku.sku_id ? '' : cur)), 1200);
    }
  };

  const dropdownList = query.trim().length >= 2 ? suggestions : trending;
  const hasFacetsData =
    facets.brand.length > 0 || facets.ram.length > 0 || facets.price.length > 0;

  return (
    <div className="site">
      <header className="site-header">
        <div className="header-inner">
          <Link href="/" className="brand" style={{ textDecoration: 'none' }}>
            <AmazonLogo width={110} height={34} />
          </Link>
          <nav aria-label="Main navigation">
            <Link href="/" aria-current="page">Home</Link>
            <Link href="/products">Catalog</Link>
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
        {/* Compact Liquid Glass Storefront Banner + Integrated Search Service */}
        <section className="hero" style={{ minHeight: 'auto', gridTemplateColumns: '1fr', marginBottom: 24, position: 'relative', zIndex: 10 }}>
          <div className="hero-copy" style={{ padding: '30px 36px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
              <div>
                <p className="eyebrow">AMAZON STOREFRONT · LIVE INVENTORY &amp; ATLAS SEARCH</p>
                <h1 style={{ fontSize: 36, margin: '8px 0 6px' }}>
                  {user ? `Welcome back, ${user.full_name}` : 'Discover Apple, Laptops, Chocolate, Drinks & More'}
                </h1>
                <p className="hero-description" style={{ maxWidth: 600 }}>
                  {user
                    ? 'Search with fuzzy matching & dynamic filters, add products to your Redis cart, and checkout with stacked vouchers.'
                    : 'Browse and add items to your Guest Cart right away — sign in anytime and your cart merges automatically.'}
                </p>
              </div>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                <Link className="button primary" href="/checkout">
                  Go to Checkout{totalCount > 0 ? ` (${totalCount})` : ''} →
                </Link>
                {!authLoading && !user && (
                  <>
                    <Link className="button secondary" href="/signin">Sign in</Link>
                    <Link className="button secondary" href="/signup">Sign up</Link>
                  </>
                )}
              </div>
            </div>

            {/* Search Bar (Autocomplete + Trending 24h + Fuzzy Search) & Category Filter Pills */}
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginTop: 22 }}>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  triggerSearch(query);
                }}
                style={{ position: 'relative', flex: '1 1 280px', maxWidth: 420, display: 'flex', gap: 8 }}
              >
                <input
                  type="search"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    if (!e.target.value.trim()) setSubmittedQuery('');
                  }}
                  onFocus={() => setSearchFocused(true)}
                  onBlur={() => setSearchFocused(false)}
                  placeholder="Search Apple, Dell, Lindt, Matcha, Sony…"
                  aria-label="Search products"
                  style={{
                    flex: 1,
                    padding: '10px 18px',
                    borderRadius: 9999,
                    border: '1px solid rgba(255, 255, 255, 0.85)',
                    background: 'rgba(255, 255, 255, 0.82)',
                    backdropFilter: 'blur(12px)',
                    fontSize: 13,
                    outline: 'none',
                  }}
                />
                <button
                  type="submit"
                  className={`${orderStyles.btn} ${orderStyles.btnPrimary}`}
                  style={{ padding: '8px 16px', fontSize: 12 }}
                >
                  {searching ? '…' : 'Search'}
                </button>

                {searchFocused && dropdownList.length > 0 && (
                  <ul
                    style={{
                      position: 'absolute',
                      top: 'calc(100% + 6px)',
                      left: 0,
                      right: 0,
                      listStyle: 'none',
                      margin: 0,
                      padding: 6,
                      borderRadius: 16,
                      background: 'rgba(255, 255, 255, 0.96)',
                      backdropFilter: 'blur(18px)',
                      border: '1px solid rgba(255, 255, 255, 0.95)',
                      boxShadow: '0 14px 36px rgba(15, 23, 42, 0.14)',
                      zIndex: 50,
                    }}
                  >
                    <li
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        letterSpacing: 1.2,
                        textTransform: 'uppercase',
                        color: '#64748b',
                        padding: '6px 12px',
                      }}
                    >
                      {query.trim().length >= 2 ? 'Suggestions' : '🔥 Trending searches (24h)'}
                    </li>
                    {dropdownList.map((item) => (
                      <li
                        key={item}
                        onMouseDown={() => triggerSearch(item)}
                        style={{
                          padding: '8px 12px',
                          borderRadius: 10,
                          fontSize: 13,
                          color: '#0f172a',
                          cursor: 'pointer',
                        }}
                      >
                        {item}
                      </li>
                    ))}
                  </ul>
                )}
              </form>

              {CATEGORIES.map((c) => {
                const active = category === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCategory(c.id)}
                    className={active ? `${orderStyles.btn} ${orderStyles.btnPrimary}` : orderStyles.btn}
                    style={{ padding: '8px 14px', fontSize: 12 }}
                  >
                    {c.icon} {c.label}
                  </button>
                );
              })}
            </div>

            {/* Dynamic Faceted Filters from search-service (Brand / RAM / Price) */}
            {hasFacetsData && (
              <div
                style={{
                  marginTop: 16,
                  paddingTop: 14,
                  borderTop: '1px solid rgba(15, 23, 42, 0.08)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                {facets.brand.length > 0 && (
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                    <span className={orderStyles.hint} style={{ fontWeight: 700, marginRight: 4 }}>Brand:</span>
                    {facets.brand.slice(0, 10).map((f) => {
                      const active = selectedFacets.brand.includes(f.value);
                      return (
                        <button
                          key={f.value}
                          type="button"
                          onClick={() => toggleFacet('brand', f.value)}
                          className={active ? `${orderStyles.btn} ${orderStyles.btnPrimary}` : orderStyles.btn}
                          style={{ padding: '4px 11px', fontSize: 11 }}
                        >
                          {f.value} ({f.count})
                        </button>
                      );
                    })}
                  </div>
                )}

                {(facets.ram.length > 0 || facets.price.length > 0) && (
                  <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}>
                    {facets.ram.length > 0 && (
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                        <span className={orderStyles.hint} style={{ fontWeight: 700 }}>RAM:</span>
                        {facets.ram.map((f) => {
                          const active = selectedFacets.ram.includes(f.value);
                          return (
                            <button
                              key={f.value}
                              type="button"
                              onClick={() => toggleFacet('ram', f.value)}
                              className={active ? `${orderStyles.btn} ${orderStyles.btnPrimary}` : orderStyles.btn}
                              style={{ padding: '4px 11px', fontSize: 11 }}
                            >
                              {f.value} ({f.count})
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {facets.price.length > 0 && (
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                        <span className={orderStyles.hint} style={{ fontWeight: 700 }}>Price:</span>
                        {facets.price.map((f) => {
                          const active = selectedFacets.price.includes(f.value);
                          return (
                            <button
                              key={f.value}
                              type="button"
                              onClick={() => toggleFacet('price', f.value)}
                              className={active ? `${orderStyles.btn} ${orderStyles.btnPrimary}` : orderStyles.btn}
                              style={{ padding: '4px 11px', fontSize: 11 }}
                            >
                              {f.label || f.value} ({f.count})
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {(submittedQuery || hasActiveFacets || category !== 'all') && (
                      <button
                        type="button"
                        onClick={clearAllFilters}
                        className={orderStyles.btn}
                        style={{ padding: '4px 12px', fontSize: 11 }}
                      >
                        ✕ Clear filters
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {error && <div className={`${orderStyles.notice} ${orderStyles.noticeError}`} role="alert">{error}</div>}
        {cartError && <div className={`${orderStyles.notice} ${orderStyles.noticeError}`} role="alert">{cartError}</div>}

        {loading ? (
          <p className="muted" role="status">Loading product catalog…</p>
        ) : displayedSkus.length === 0 ? (
          <section className={orderStyles.card}>
            <p className={orderStyles.empty}>No products matched your filter. Try clearing the search box or filters.</p>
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
            {displayedSkus.map((sku) => {
              const cat = classifySku(sku);
              const soldOut = sku.available_stock <= 0;
              const inCart = qtyBySku[sku.sku_id] || 0;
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
      </main>

      <footer className="site-footer">
        <span>Amazon Clone</span>
        <span>Microservices Commerce</span>
      </footer>
    </div>
  );
}
