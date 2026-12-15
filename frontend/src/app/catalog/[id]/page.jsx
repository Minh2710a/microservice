'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/context/CartContext';
import PageShell from '@/components/orders/PageShell';
import orderStyles from '@/components/orders/orders.module.css';
import { readCatalog, writeCatalog, money } from '@/lib/catalog';

function ProductDetail({ product }) {
  const router = useRouter();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const { addItem, qtyBySku, error: cartError } = useCart();
  const [attributes, setAttributes] = useState(() =>
    Object.fromEntries((product.skus[0]?.attributes || []).map((a) => [a.key, a.value]))
  );
  const [offerId, setOfferId] = useState(null);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [addedNotice, setAddedNotice] = useState('');

  const sku = product.skus.find((s) =>
    product.variationAxes.every((axis) =>
      s.attributes.some((a) => a.key === axis.key && a.value === attributes[axis.key])
    )
  );
  const offer = sku?.offers.find((o) => o._id === offerId) || sku?.buyBox;
  const cartSkuKey = sku?.inventorySkuId || sku?.barcode || '';
  const inCart = cartSkuKey ? qtyBySku[cartSkuKey] || 0 : 0;
  const coverUrl = product.media?.find((m) => m.type?.startsWith('image/'))?.url || '';

  const handleAddToCart = async () => {
    if (!sku || !offer) return;
    setAdding(true);
    setAddedNotice('');
    const unitPrice = offer.currency === 'VND' ? offer.priceMinor : Math.round(offer.priceMinor / 100);
    const ok = await addItem(
      {
        sku: cartSkuKey,
        spuId: product.inventorySpuId || product._id,
        productId: product.inventorySpuId || product._id,
        name: product.name,
        price: unitPrice,
        thumbnailUrl: coverUrl,
      },
      1
    );
    setAdding(false);
    if (ok) {
      setAddedNotice(`Added ${product.name} (${offer.seller.name}) to your Redis cart.`);
    }
  };

  const handleDeleteProduct = async () => {
    if (!window.confirm(`Delete "${product.name}" from Catalog? This will remove the SPU, all its SKUs, and offers.`)) {
      return;
    }
    setDeleting(true);
    setDeleteError('');
    try {
      await writeCatalog('DELETE', `/products/${product._id}`);
      router.push('/products');
    } catch (err) {
      setDeleteError(err.response?.data?.message || err.message || 'Unable to delete product.');
      setDeleting(false);
    }
  };

  return (
    <div className={orderStyles.grid}>
      <div className={orderStyles.stack}>
        <section className={orderStyles.card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
            <span className={orderStyles.badge}>{product.brand}</span>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {product.inventorySpuId && (
                <Link href={`/products/${product.inventorySpuId}`} className={orderStyles.btn} style={{ padding: '6px 12px', fontSize: 12 }}>
                  Reviews &amp; Q&amp;A →
                </Link>
              )}
              <Link href="/products" className={orderStyles.btn} style={{ padding: '6px 12px', fontSize: 12 }}>
                ← Back to Catalog
              </Link>
              {isAdmin && (
                <button
                  type="button"
                  className={`${orderStyles.btn} ${orderStyles.btnDanger}`}
                  style={{ padding: '6px 12px', fontSize: 12 }}
                  disabled={deleting}
                  onClick={handleDeleteProduct}
                >
                  {deleting ? 'Deleting…' : '🗑 Delete Product'}
                </button>
              )}
            </div>
          </div>
          {deleteError && <div role="alert" className={`${orderStyles.notice} ${orderStyles.noticeError}`} style={{ marginBottom: 14 }}>{deleteError}</div>}

          {product.media.length === 0 ? (
            <div style={{ aspectRatio: '16 / 9', borderRadius: 18, display: 'grid', placeItems: 'center', background: 'rgba(226,232,240,0.45)', color: '#64748b', marginBottom: 16 }}>
              No media uploaded yet
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: product.media.length > 1 ? 'repeat(auto-fit, minmax(220px, 1fr))' : '1fr', gap: 12, marginBottom: 16 }}>
              {product.media.map((m) =>
                m.type.startsWith('video/') ? (
                  <video key={m.key} controls style={{ width: '100%', maxHeight: 340, borderRadius: 18, background: '#0f172a' }} src={m.url} />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={m.key}
                    src={m.url}
                    alt={product.name}
                    style={{ width: '100%', maxHeight: 340, objectFit: 'cover', borderRadius: 18, display: 'block' }}
                  />
                )
              )}
            </div>
          )}

          {product.description && <p style={{ fontSize: 14, lineHeight: 1.6, color: '#334155', marginBottom: 18 }}>{product.description}</p>}

          {product.specs.length > 0 && (
            <>
              <h2 style={{ marginBottom: 10 }}>Technical Specifications</h2>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 10, marginBottom: 20 }}>
                {product.specs.map((s) => (
                  <div
                    key={s.key}
                    style={{ padding: '10px 14px', borderRadius: 14, background: 'rgba(255,255,255,0.65)', border: '1px solid rgba(255,255,255,0.85)' }}
                  >
                    <div className={orderStyles.hint} style={{ textTransform: 'uppercase', fontSize: 10, fontWeight: 700 }}>{s.key}</div>
                    <strong style={{ fontSize: 14, color: '#0f172a' }}>{String(s.value)}{s.unit ? ` ${s.unit}` : ''}</strong>
                  </div>
                ))}
              </div>
            </>
          )}

          <h2 style={{ marginBottom: 10 }}>Select Variant</h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 18 }}>
            {product.variationAxes.map((axis) => (
              <label key={axis.key} style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 180, fontSize: 12, fontWeight: 600 }}>
                {axis.key}
                <select
                  className={orderStyles.select}
                  style={{ margin: 0 }}
                  value={attributes[axis.key] || ''}
                  onChange={(e) => {
                    setAttributes((prev) => ({ ...prev, [axis.key]: e.target.value }));
                    setOfferId(null);
                    setAddedNotice('');
                  }}
                >
                  <option value="" disabled>Select {axis.key}</option>
                  {axis.values.map((v) => (
                    <option key={v} value={v}>{v}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>

          {!sku ? (
            <p className={orderStyles.empty}>No SKU exists for this combination of attributes.</p>
          ) : (
            <>
              <p className={orderStyles.hint} style={{ marginBottom: 12 }}>
                Barcode: <strong>{sku.barcode}</strong>
                {sku.inventorySkuId && <> · Inventory SKU: <strong>{sku.inventorySkuId}</strong></>}
              </p>

              <h2 style={{ marginBottom: 10 }}>Compare Sellers (Buy Box Ranking)</h2>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ textAlign: 'left', borderBottom: '1px solid rgba(15,23,42,0.1)' }}>
                      <th style={{ padding: '8px 10px' }}>Seller</th>
                      <th style={{ padding: '8px 10px' }}>Price + Shipping</th>
                      <th style={{ padding: '8px 10px' }}>Reputation</th>
                      <th style={{ padding: '8px 10px' }}>Stock</th>
                      <th style={{ padding: '8px 10px' }}>Score</th>
                      <th style={{ padding: '8px 10px' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sku.offers.map((o) => {
                      const isWinner = o._id === sku.buyBox?._id;
                      const isSelected = o._id === offer?._id;
                      return (
                        <tr
                          key={o._id}
                          style={{
                            borderBottom: '1px solid rgba(15,23,42,0.06)',
                            background: isSelected ? 'rgba(255, 224, 71, 0.16)' : 'transparent',
                          }}
                        >
                          <td style={{ padding: '10px' }}>
                            <strong>{o.seller.name}</strong>
                            {isWinner && (
                              <span className={`${orderStyles.badge} ${orderStyles.green}`} style={{ marginLeft: 8 }}>
                                ★ Buy Box
                              </span>
                            )}
                          </td>
                          <td style={{ padding: '10px' }}>
                            {money(o.priceMinor, o.currency)}
                            {o.shippingMinor > 0 ? ` + ${money(o.shippingMinor, o.currency)}` : ' (Free ship)'}
                          </td>
                          <td style={{ padding: '10px' }}>{o.seller.reputation}/5</td>
                          <td style={{ padding: '10px' }}>{o.stock}</td>
                          <td style={{ padding: '10px' }}>{typeof o.score === 'number' ? o.score.toFixed(3) : '—'}</td>
                          <td style={{ padding: '10px' }}>
                            <button
                              type="button"
                              className={isSelected ? `${orderStyles.btn} ${orderStyles.btnPrimary}` : orderStyles.btn}
                              style={{ padding: '5px 12px', fontSize: 12 }}
                              onClick={() => setOfferId(o._id)}
                              disabled={isSelected}
                            >
                              {isSelected ? 'Selected' : 'Select'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      </div>

      {/* ------------------------------ Buy Box Aside ------------------------------ */}
      <aside className={orderStyles.card} aria-live="polite" style={{ alignSelf: 'start' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <h2>Buy Box</h2>
          {offer && offer._id === sku?.buyBox?._id && (
            <span className={`${orderStyles.badge} ${orderStyles.green}`}>★ Default Winner</span>
          )}
        </div>

        {offer ? (
          <div className={orderStyles.stack}>
            <div>
              <div style={{ fontSize: 28, fontWeight: 700, color: '#0f172a' }}>
                {money(offer.totalMinor, offer.currency)}
              </div>
              <p className={orderStyles.hint}>
                {offer.shippingMinor > 0
                  ? `Includes ${money(offer.shippingMinor, offer.currency)} shipping`
                  : 'Free shipping included'}
              </p>
            </div>

            <div className={orderStyles.summaryRow}>
              <span className={orderStyles.hint}>Sold by</span>
              <strong>{offer.seller.name}</strong>
            </div>
            <div className={orderStyles.summaryRow}>
              <span className={orderStyles.hint}>Seller rating</span>
              <strong>{offer.seller.reputation} / 5.0</strong>
            </div>
            <div className={orderStyles.summaryRow}>
              <span className={orderStyles.hint}>Stock</span>
              <span className={`${orderStyles.badge} ${orderStyles.green}`}>{offer.stock} available</span>
            </div>

            {cartError && <div className={`${orderStyles.notice} ${orderStyles.noticeError}`} role="alert">{cartError}</div>}
            {addedNotice && <div className={`${orderStyles.notice} ${orderStyles.noticeSuccess}`} role="status">{addedNotice}</div>}

            <button
              type="button"
              className={`${orderStyles.btn} ${orderStyles.btnPrimary} ${orderStyles.btnFull}`}
              disabled={adding || offer.stock <= 0}
              onClick={handleAddToCart}
            >
              {adding ? 'Adding to cart…' : inCart > 0 ? `+ Add 1 more (${inCart} in cart)` : 'Add to Cart'}
            </button>

            <Link href="/checkout" className={`${orderStyles.btn} ${orderStyles.btnFull}`}>
              Go to Checkout →
            </Link>
          </div>
        ) : (
          <p className={orderStyles.empty}>No eligible seller offers currently in stock for this variant.</p>
        )}
      </aside>
    </div>
  );
}

function ProductPageContent() {
  const { id } = useParams();
  const [product, setProduct] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    readCatalog(`/products/${id}`, controller.signal)
      .then((data) => {
        setProduct(data.product);
        setError('');
      })
      .catch((err) => {
        if (err.name !== 'AbortError') setError(err.message);
      });
    return () => controller.abort();
  }, [id]);

  return (
    <PageShell active="catalog" breadcrumb={`Catalog / ${product?.name || 'Product'}`} title={product?.name || 'Catalog Product'}>
      {error ? (
        <div role="alert" className={`${orderStyles.notice} ${orderStyles.noticeError}`}>{error}</div>
      ) : product?._id === id ? (
        <ProductDetail key={id} product={product} />
      ) : (
        <p className="muted" role="status">Loading product from catalog cache…</p>
      )}
    </PageShell>
  );
}

export default function ProductPage() {
  return (
    <Suspense fallback={<PageShell active="catalog" breadcrumb="Catalog" title="Catalog Product"><p className="muted">Loading…</p></PageShell>}>
      <ProductPageContent />
    </Suspense>
  );
}
