'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import api from '@/lib/axios';
import { inventoryApi, orderApi } from '@/lib/servicesApi';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/context/CartContext';
import { formatVnd, getErrorMessage } from '@/lib/format';
import PageShell from '@/components/orders/PageShell';
import FrequentlyBoughtTogether from '@/components/search/FrequentlyBoughtTogether';
import styles from '@/components/orders/orders.module.css';

const MAX_QTY = 10;
const PAYMENT_LABEL = { mock: 'Mock payment (demo buttons)', stripe: 'Stripe (test mode)', vnpay: 'VNPay (sandbox)' };

const newKey = () => crypto.randomUUID();

/** Address from the auth-service address book -> snapshot sent to the order-service. */
const toSnapshot = (a) => ({
  recipient_name: a.recipient_name,
  phone: a.phone,
  address_line: a.address_line,
  ward: a.ward,
  district: a.district,
  city: a.city,
  postal_code: a.postal_code,
  country: a.country,
});

export default function CheckoutPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const {
    items: cartItems,
    saved,
    alerts,
    loading: cartLoading,
    error: cartError,
    updateItemQty,
    removeItem,
    clearCart,
    saveForLater,
    moveToCart,
    removeSavedItem,
    acceptPriceChanges,
  } = useCart();

  const [config, setConfig] = useState(null);
  const [skus, setSkus] = useState([]);
  const [addresses, setAddresses] = useState([]);
  const [availableVouchers, setAvailableVouchers] = useState([]);
  const [loadingMeta, setLoadingMeta] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [addressId, setAddressId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('mock');

  // Vouchers
  const [voucherCodes, setVoucherCodes] = useState([]);
  const [voucherInput, setVoucherInput] = useState('');
  const [voucherPreview, setVoucherPreview] = useState({ ok: true, applied: [], errors: [], total_discount: 0 });

  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState('');

  // Idempotency-Key: one per "intent to buy". Same cart + vouchers + address + payment => same key.
  const keyRef = useRef({ signature: '', key: '' });

  const loadStockAndVouchers = useCallback(async () => {
    const [inv, vRes] = await Promise.all([
      inventoryApi.get('/api/inventory/skus'),
      user
        ? orderApi.get('/api/orders/vouchers/available').catch(() => ({ data: { vouchers: [] } }))
        : Promise.resolve({ data: { vouchers: [] } }),
    ]);
    setSkus(inv.data.skus || []);
    setAvailableVouchers(vRes.data.vouchers || []);
  }, [user]);

  const loadAddresses = useCallback(async () => {
    if (!user) return;
    try {
      const { data } = await api.get('/api/auth/addresses');
      const list = data.addresses || [];
      setAddresses(list);
      setAddressId((prev) => {
        if (prev && list.some((a) => a.id === prev)) return prev;
        return (list.find((a) => a.is_default) || list[0] || {}).id || '';
      });
    } catch (err) {
      setLoadError((prev) => prev || getErrorMessage(err, 'Unable to load your delivery addresses.'));
    }
  }, [user]);

  // Load inventory SKUs for everyone (including guests); load order config/addresses/vouchers independently when signed in
  useEffect(() => {
    if (authLoading) return;
    let cancelled = false;
    setLoadingMeta(true);

    if (!user) {
      inventoryApi
        .get('/api/inventory/skus')
        .then((inv) => {
          if (!cancelled) {
            setSkus(inv.data.skus || []);
            setLoadError('');
          }
        })
        .catch(() => {
          // Guest can still view Redis cart items even if inventory-service is temporarily unreachable
        })
        .finally(() => {
          if (!cancelled) setLoadingMeta(false);
        });
      return () => {
        cancelled = true;
      };
    }

    Promise.allSettled([
      orderApi.get('/api/orders/config'),
      inventoryApi.get('/api/inventory/skus'),
      api.get('/api/auth/addresses'),
      orderApi.get('/api/orders/vouchers/available'),
    ])
      .then(([cfgRes, invRes, addrRes, vRes]) => {
        if (cancelled) return;
        const errors = [];

        if (cfgRes.status === 'fulfilled' && cfgRes.value.data?.config) {
          const cfg = cfgRes.value.data.config;
          setConfig(cfg);
          setPaymentMethod(cfg.payment_methods.includes('mock') ? 'mock' : cfg.payment_methods[0] || 'mock');
        } else if (cfgRes.status === 'rejected') {
          errors.push(getErrorMessage(cfgRes.reason, 'Unable to reach order-service (:4005).'));
        }

        if (invRes.status === 'fulfilled') {
          setSkus(invRes.value.data.skus || []);
        } else {
          errors.push(getErrorMessage(invRes.reason, 'Unable to reach inventory-service (:4004).'));
        }

        if (addrRes.status === 'fulfilled') {
          const list = addrRes.value.data.addresses || [];
          setAddresses(list);
          setAddressId((prev) => {
            if (prev && list.some((a) => a.id === prev)) return prev;
            return (list.find((a) => a.is_default) || list[0] || {}).id || '';
          });
        } else {
          errors.push(getErrorMessage(addrRes.reason, 'Unable to load your delivery addresses.'));
        }

        if (vRes.status === 'fulfilled') {
          setAvailableVouchers(vRes.value.data.vouchers || []);
        } else {
          setAvailableVouchers([]);
        }

        setLoadError(errors.join(' '));
      })
      .finally(() => {
        if (!cancelled) setLoadingMeta(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authLoading, user]);

  const skuById = useMemo(() => new Map(skus.map((s) => [s.sku_id, s])), [skus]);
  const address =
    addresses.find((a) => String(a.id) === String(addressId)) ||
    addresses.find((a) => a.is_default) ||
    addresses[0] ||
    null;

  // Map Redis cart items -> order checkout payload items
  const items = useMemo(
    () =>
      cartItems
        .filter((ci) => ci.qty > 0)
        .map((ci) => ({ sku_id: ci.sku, quantity: ci.qty })),
    [cartItems]
  );

  // Live voucher preview whenever cart or selected voucher codes change
  useEffect(() => {
    if (!user || items.length === 0 || voucherCodes.length === 0) {
      setVoucherPreview({ ok: true, applied: [], errors: [], total_discount: 0 });
      return;
    }
    let cancelled = false;
    orderApi
      .post('/api/orders/vouchers/preview', { items, voucher_codes: voucherCodes })
      .then(({ data }) => {
        if (!cancelled && data.preview) setVoucherPreview(data.preview);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user, items, voucherCodes, previewTick]);

  // Group cart items by seller (same split + fee rule as order-service)
  const packages = useMemo(() => {
    const groups = new Map();
    for (const ci of cartItems) {
      if (ci.qty <= 0) continue;
      const live = skuById.get(ci.sku);
      const sku = live || {
        sku_id: ci.sku,
        spu_id: ci.spuId || ci.productId || ci.sku,
        seller_id: 'default',
        seller_name: 'Amazon Store',
        product_title: ci.name,
        variant_label: '',
        thumbnail_url: ci.thumbnailUrl || '',
        unit_price: Number(ci.price ?? ci.priceAtAdd ?? 0),
        available_stock: MAX_QTY,
        is_flash_sale: false,
      };
      const unitPrice = Number(ci.price ?? sku.unit_price ?? 0);
      if (!groups.has(sku.seller_id)) {
        groups.set(sku.seller_id, { seller_id: sku.seller_id, seller_name: sku.seller_name, lines: [], subtotal: 0 });
      }
      const group = groups.get(sku.seller_id);
      group.lines.push({ sku: { ...sku, unit_price: unitPrice }, cartItem: ci, quantity: ci.qty });
      group.subtotal += unitPrice * ci.qty;
    }
    return [...groups.values()].map((g) => ({
      ...g,
      shipping: config
        ? g.subtotal >= (config.free_shipping_threshold ?? 0)
          ? 0
          : config.shipping_fee ?? 0
        : 0,
    }));
  }, [cartItems, skuById, config]);

  const subtotal = packages.reduce((s, p) => s + p.subtotal, 0);
  const shipping = packages.reduce((s, p) => s + p.shipping, 0);
  const discount = voucherPreview.total_discount || 0;
  const total = Math.max(0, subtotal + shipping - discount);

  const hasOutOfStock = useMemo(
    () => packages.some((pkg) => pkg.lines.some(({ sku, quantity }) => sku.available_stock <= 0 || quantity > sku.available_stock)),
    [packages]
  );
  const hasInvalidVoucher = voucherCodes.length > 0 && (!voucherPreview.ok || (voucherPreview.errors?.length || 0) > 0);
  const [previewTick, setPreviewTick] = useState(0);

  const payload = useMemo(
    () => ({
      items,
      voucher_codes: voucherCodes,
      payment_method: paymentMethod,
      shipping_address: address ? toSnapshot(address) : {},
    }),
    [items, voucherCodes, paymentMethod, address]
  );

  const keyFor = () => {
    const signature = JSON.stringify(payload);
    if (keyRef.current.signature !== signature) {
      keyRef.current = { signature, key: newKey() };
    }
    return keyRef.current.key;
  };

  const toggleCode = (code) => {
    const upper = code.trim().toUpperCase();
    if (!upper) return;
    setVoucherCodes((prev) => (prev.includes(upper) ? prev.filter((c) => c !== upper) : [...prev, upper]));
  };

  const addCodeFromInput = (e) => {
    e.preventDefault();
    const upper = voucherInput.trim().toUpperCase();
    if (!upper) return;
    if (!voucherCodes.includes(upper)) setVoucherCodes((prev) => [...prev, upper]);
    setVoucherInput('');
  };

  const validateBeforeSend = () => {
    if (!user) return 'Please sign in to place your order.';
    if (items.length === 0) return 'Add at least one product to your cart first.';
    if (hasOutOfStock) return 'Out of stock: one or more items in your cart are unavailable. Please remove them to continue.';
    if (hasInvalidVoucher) return voucherPreview.errors?.[0]?.message || 'Coupon exhausted or invalid. Please remove it to continue.';
    if (!address) return 'Choose a delivery address (add one in Your account first).';
    if (!paymentMethod) return 'Choose a payment method.';
    return '';
  };

  const placeOrder = async () => {
    const problem = validateBeforeSend();
    if (problem) return setError(problem);

    setPlacing(true);
    setError('');
    const key = keyFor();
    try {
      const response = await orderApi.post('/api/orders/checkout', payload, {
        headers: { 'Idempotency-Key': key },
        validateStatus: () => true,
      });
      if (response.status === 201 || response.status === 200) {
        keyRef.current = { signature: '', key: '' };
        await clearCart();
        return router.push(`/orders/${response.data.order.id}`);
      }

      if (response.status < 500 && response.data?.code !== 'IDEMPOTENCY_IN_PROGRESS') {
        keyRef.current = { signature: '', key: '' };
      }
      const errCode = response.data?.code;
      const errMsg =
        errCode === 'OUT_OF_STOCK'
          ? `Out of stock: ${response.data?.message || 'This product just sold out.'}`
          : errCode === 'VOUCHER_EXHAUSTED'
            ? `Coupon exhausted: ${response.data?.message || 'This voucher has run out of uses.'}`
            : response.data?.message || 'Could not place the order.';
      setError(errMsg);
      setPreviewTick((t) => t + 1);
      return loadStockAndVouchers().catch(() => {});
    } catch (err) {
      return setError(getErrorMessage(err));
    } finally {
      setPlacing(false);
    }
  };

  const hasPriceDrift = alerts.some((a) => a.type === 'PRICE_CHANGED');
  const firstCartProductId = cartItems[0]?.productId || cartItems[0]?.spuId || '';

  return (
    <PageShell active="checkout" breadcrumb="Cart & Checkout" title="Cart & Checkout">
      {authLoading || loadingMeta || cartLoading ? (
        <p className="muted" role="status">Loading your cart…</p>
      ) : (
        <div className={styles.stack}>
          {loadError && <div className={`${styles.notice} ${styles.noticeError}`} role="alert">{loadError}</div>}
          {cartError && <div className={`${styles.notice} ${styles.noticeError}`} role="alert">{cartError}</div>}

          {/* -------------------- Price Drift & Stock Alerts (cart-service gRPC) -------------------- */}
          {alerts.length > 0 && (
            <section className={`${styles.notice} ${styles.noticeError}`} role="alert" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <strong>Cart price &amp; stock updates</strong>
                {hasPriceDrift && (
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnPrimary}`}
                    style={{ padding: '6px 14px', fontSize: 12 }}
                    onClick={acceptPriceChanges}
                  >
                    Accept new prices
                  </button>
                )}
              </div>
              {alerts.map((alert) => (
                <div key={`${alert.type}-${alert.sku}`} style={{ fontSize: 13 }}>
                  {alert.type === 'PRICE_CHANGED' && (
                    <>
                      Price of <strong>{alert.name}</strong> changed from <strong>{formatVnd(alert.oldPrice)}</strong> to{' '}
                      <strong>{formatVnd(alert.newPrice)}</strong>.
                    </>
                  )}
                  {alert.type === 'OUT_OF_STOCK' && (
                    <>
                      <strong>{alert.name}</strong> is currently out of stock.
                    </>
                  )}
                  {alert.type === 'INSUFFICIENT_STOCK' && (
                    <>
                      <strong>{alert.name}</strong> only has {alert.available} left in stock.
                    </>
                  )}
                </div>
              ))}
            </section>
          )}

          {items.length === 0 ? (
            <section className={styles.card} style={{ textAlign: 'center', padding: '52px 28px' }}>
              <div style={{ fontSize: 42, marginBottom: 12 }}>🛒</div>
              <h2>Your cart is empty</h2>
              <p className={styles.hint} style={{ maxWidth: 440, margin: '8px auto 0', fontSize: 13 }}>
                Browse Apple devices, laptops, gourmet chocolate, drinks and electronics on the Home storefront and click <strong>Add to cart</strong>.
              </p>
              <div className={styles.btnRow} style={{ justifyContent: 'center', marginTop: 22 }}>
                <Link className={`${styles.btn} ${styles.btnPrimary}`} href="/">
                  Browse products on Home →
                </Link>
              </div>
            </section>
          ) : (
            <div className={styles.grid}>
              {/* ------------------------------ cart items (Redis) ------------------------------ */}
              <section className={styles.card} aria-labelledby="products-heading">
                <div className={styles.cardHeader}>
                  <div>
                    <h2 id="products-heading">Items in your cart {!user && <span className={styles.badge}>Guest Cart</span>}</h2>
                    <p className={styles.hint}>
                      Synced in Redis with live price &amp; stock check via gRPC. Orders split automatically by seller.
                    </p>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <Link href="/" className={styles.btn} style={{ padding: '7px 14px', fontSize: 12 }}>
                      + Add more
                    </Link>
                    <button
                      type="button"
                      className={`${styles.btn} ${styles.btnDanger}`}
                      style={{ padding: '7px 14px', fontSize: 12 }}
                      onClick={clearCart}
                    >
                      Clear cart
                    </button>
                  </div>
                </div>

                {packages.map((pkg) => (
                  <div key={pkg.seller_id} className={styles.sellerGroup}>
                    <div className={styles.sellerName}>{pkg.seller_name}</div>
                    {pkg.lines.map(({ sku, quantity }) => {
                      const soldOut = sku.available_stock <= 0;
                      return (
                        <div key={sku.sku_id} className={styles.line} style={{ alignItems: 'center' }}>
                          {sku.thumbnail_url && (
                            <Link
                              href={`/products/${sku.spu_id}`}
                              style={{ width: 56, height: 56, borderRadius: 12, overflow: 'hidden', flexShrink: 0, display: 'block' }}
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={sku.thumbnail_url}
                                alt={sku.product_title}
                                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                              />
                            </Link>
                          )}
                          <div className={styles.lineMain}>
                            <div className={styles.title}>
                              <Link href={`/products/${sku.spu_id}`}>{sku.product_title}</Link>
                              {sku.is_flash_sale && <span className={`${styles.badge} ${styles.flash}`}>Flash sale</span>}
                            </div>
                            <div className={styles.meta}>
                              {sku.variant_label ? `${sku.variant_label} · ` : ''}
                              {soldOut ? <strong style={{ color: '#a12622' }}>Sold out</strong> : `${sku.available_stock} in stock`}
                            </div>
                            <div style={{ display: 'flex', gap: 10, marginTop: 6 }}>
                              <button
                                type="button"
                                className={styles.btn}
                                style={{ padding: '4px 10px', fontSize: 11 }}
                                onClick={() => saveForLater(sku.sku_id)}
                              >
                                Save for later
                              </button>
                              <button
                                type="button"
                                className={styles.btn}
                                style={{ padding: '4px 10px', fontSize: 11, color: '#a12622' }}
                                onClick={() => removeItem(sku.sku_id)}
                              >
                                Remove
                              </button>
                            </div>
                          </div>
                          <div className={styles.price}>{formatVnd(sku.unit_price * quantity)}</div>
                          <div className={styles.qty} aria-label={`Quantity of ${sku.product_title}`}>
                            <button type="button" onClick={() => updateItemQty(sku.sku_id, quantity - 1)} aria-label="Decrease">−</button>
                            <span>{quantity}</span>
                            <button
                              type="button"
                              onClick={() => updateItemQty(sku.sku_id, quantity + 1)}
                              disabled={soldOut || quantity >= Math.min(MAX_QTY, sku.available_stock)}
                              aria-label="Increase"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </section>

              {/* ------------------------------ summary / guest sign-in ------------------------------ */}
              <div className={styles.stack}>
                {!user ? (
                  <section className={styles.card}>
                    <h2>Sign in to place your order</h2>
                    <p className={styles.hint} style={{ marginTop: 6, lineHeight: 1.6 }}>
                      Your Guest Cart is saved in Redis. Sign in or create an account and your items will automatically merge into your personal cart so you can apply vouchers and pay.
                    </p>
                    <div className={`${styles.summaryRow} ${styles.summaryTotal}`} style={{ marginTop: 16 }}>
                      <span>Subtotal</span>
                      <span>{formatVnd(subtotal)}</span>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 16 }}>
                      <Link className={`${styles.btn} ${styles.btnPrimary} ${styles.btnFull}`} href="/signin?redirect=/checkout">
                        Sign in &amp; merge cart →
                      </Link>
                      <Link className={`${styles.btn} ${styles.btnFull}`} href="/signup?redirect=/checkout">
                        Create an account
                      </Link>
                    </div>
                  </section>
                ) : (
                  <>
                    <section className={styles.card} aria-labelledby="delivery-heading">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <h2 id="delivery-heading">Delivery address</h2>
                        <button
                          type="button"
                          className={styles.btn}
                          style={{ padding: '4px 10px', fontSize: 11 }}
                          onClick={loadAddresses}
                        >
                          Refresh
                        </button>
                      </div>
                      {addresses.length === 0 ? (
                        <p className={styles.empty}>
                          You have no saved address. <Link href="/account">Add one in Your account</Link> first.
                        </p>
                      ) : (
                        <>
                          <select
                            className={styles.select}
                            value={addressId}
                            onChange={(e) => setAddressId(e.target.value)}
                            aria-label="Delivery address"
                          >
                            {addresses.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.recipient_name} — {a.address_line}, {a.city}{a.is_default ? ' (default)' : ''}
                              </option>
                            ))}
                          </select>
                          {address && <p className={styles.hint}>Phone: {address.phone}</p>}
                        </>
                      )}
                    </section>

                    <section className={styles.card} aria-labelledby="vouchers-heading">
                      <h2 id="vouchers-heading">Vouchers &amp; promo codes</h2>
                      <p className={styles.hint}>Stack up to 1 platform voucher + 1 shop voucher per seller.</p>

                      <form onSubmit={addCodeFromInput} style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                        <input
                          type="text"
                          placeholder="Enter code (e.g. WELCOME50K)"
                          value={voucherInput}
                          onChange={(e) => setVoucherInput(e.target.value.toUpperCase())}
                          style={{ flex: 1, border: '1px solid rgba(148, 163, 184, 0.42)', borderRadius: 9999, padding: '10px 16px', fontSize: 13, background: 'rgba(255, 255, 255, 0.74)' }}
                          aria-label="Voucher code"
                        />
                        <button type="submit" className={styles.btn}>Apply</button>
                      </form>

                      {availableVouchers.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
                          {availableVouchers.map((v) => {
                            const active = voucherCodes.includes(v.code);
                            const exhausted = v.remaining_uses <= 0;
                            const blocked = exhausted && !active;
                            return (
                              <button
                                key={v.id}
                                type="button"
                                onClick={() => !blocked && toggleCode(v.code)}
                                disabled={blocked}
                                className={`${styles.btn} ${active ? styles.btnPrimary : ''}`}
                                style={{
                                  padding: '6px 12px',
                                  fontSize: 12,
                                  ...(blocked
                                    ? { opacity: 0.45, filter: 'blur(0.4px)', textDecoration: 'line-through', cursor: 'not-allowed' }
                                    : {}),
                                }}
                                title={
                                  exhausted
                                    ? `${v.code} — Coupon exhausted (0 left)`
                                    : `${v.title} · min ${formatVnd(v.min_order_amount)} · ${v.remaining_uses} left`
                                }
                              >
                                {active ? '✓ ' : '+ '}{v.code}
                                <span style={{ opacity: 0.75, marginLeft: 4 }}>
                                  {exhausted ? (active ? '(Exhausted · click to remove)' : '(Exhausted)') : `(${v.remaining_uses})`}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {voucherPreview.errors?.length > 0 && (
                        <div className={`${styles.notice} ${styles.noticeError}`} role="alert">
                          {voucherPreview.errors.map((e, idx) => (
                            <div key={idx}>{e.message}</div>
                          ))}
                        </div>
                      )}
                      {voucherPreview.applied?.length > 0 && (
                        <div className={`${styles.notice} ${styles.noticeSuccess}`}>
                          {voucherPreview.applied.map((a) => (
                            <div key={a.code}>
                              <strong>{a.code}</strong>: −{formatVnd(a.discount_amount)}
                            </div>
                          ))}
                        </div>
                      )}
                    </section>

                    <section className={styles.card} aria-labelledby="summary-heading">
                      <h2 id="summary-heading">Order summary</h2>

                      {packages.map((pkg, index) => (
                        <div key={pkg.seller_name} className={styles.sellerGroup}>
                          <div className={styles.sellerName}>Package {index + 1} · {pkg.seller_name}</div>
                          {pkg.lines.map(({ sku, quantity }) => (
                            <div key={sku.sku_id} className={styles.summaryRow}>
                              <span>{sku.product_title} × {quantity}</span>
                              <span>{formatVnd(sku.unit_price * quantity)}</span>
                            </div>
                          ))}
                          <div className={styles.summaryRow}>
                            <span className={styles.hint}>Shipping</span>
                            <span className={styles.hint}>{pkg.shipping ? formatVnd(pkg.shipping) : 'Free'}</span>
                          </div>
                        </div>
                      ))}

                      {discount > 0 && (
                        <div className={styles.summaryRow} style={{ color: '#065f46', fontWeight: 600 }}>
                          <span>Voucher discount</span>
                          <span>−{formatVnd(discount)}</span>
                        </div>
                      )}

                      <div className={`${styles.summaryRow} ${styles.summaryTotal}`}>
                        <span>Total</span>
                        <span>{formatVnd(total)}</span>
                      </div>

                      <h2 style={{ marginTop: 18 }}>Payment</h2>
                      {(config?.payment_methods || []).map((method) => (
                        <label key={method} className={styles.radioRow}>
                          <input
                            type="radio"
                            name="payment"
                            value={method}
                            checked={paymentMethod === method}
                            onChange={() => setPaymentMethod(method)}
                          />
                          {PAYMENT_LABEL[method] || method}
                        </label>
                      ))}

                      {error && <div className={`${styles.notice} ${styles.noticeError}`} role="alert">{error}</div>}

                      <button
                        type="button"
                        className={`${styles.btn} ${styles.btnPrimary} ${styles.btnFull}`}
                        onClick={placeOrder}
                        disabled={placing || items.length === 0 || hasOutOfStock || hasInvalidVoucher}
                      >
                        {placing
                          ? 'Placing order…'
                          : hasOutOfStock
                            ? 'Out of stock — cannot place order'
                            : hasInvalidVoucher
                              ? 'Coupon exhausted — remove to continue'
                              : `Place order · ${formatVnd(total)}`}
                      </button>
                      <p className={styles.hint}>
                        Your items &amp; vouchers are reserved for {Math.round((config?.reservation_ttl_seconds || 900) / 60)} minutes while you pay.
                      </p>
                    </section>
                  </>
                )}
              </div>
            </div>
          )}

          {/* -------------------- Saved for Later (cart-service Redis) -------------------- */}
          {saved.length > 0 && (
            <section className={styles.card} aria-labelledby="saved-heading">
              <div className={styles.cardHeader}>
                <div>
                  <h2 id="saved-heading">Saved for later ({saved.length})</h2>
                  <p className={styles.hint}>Move items back into your cart whenever you are ready to buy them.</p>
                </div>
              </div>
              {saved.map((item) => {
                const live = skuById.get(item.sku);
                const thumb = item.thumbnailUrl || live?.thumbnail_url || '';
                const spu = item.spuId || live?.spu_id || item.productId || item.sku;
                return (
                  <div key={item.sku} className={styles.line} style={{ alignItems: 'center' }}>
                    {thumb && (
                      <Link
                        href={`/products/${spu}`}
                        style={{ width: 48, height: 48, borderRadius: 10, overflow: 'hidden', flexShrink: 0, display: 'block' }}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={thumb} alt={item.name} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                      </Link>
                    )}
                    <div className={styles.lineMain}>
                      <div className={styles.title}>
                        <Link href={`/products/${spu}`}>{item.name}</Link>
                      </div>
                      <div className={styles.meta}>Qty: {item.qty}</div>
                    </div>
                    <div className={styles.price}>{formatVnd(item.price)}</div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className={`${styles.btn} ${styles.btnPrimary}`}
                        style={{ padding: '6px 12px', fontSize: 12 }}
                        onClick={() => moveToCart(item.sku)}
                      >
                        Move to cart
                      </button>
                      <button
                        type="button"
                        className={styles.btn}
                        style={{ padding: '6px 12px', fontSize: 12 }}
                        onClick={() => removeSavedItem(item.sku)}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                );
              })}
            </section>
          )}

          {/* -------------------- Frequently Bought Together (search-service) -------------------- */}
          {firstCartProductId && (
            <section className={styles.card}>
              <FrequentlyBoughtTogether productId={firstCartProductId} />
            </section>
          )}
        </div>
      )}
    </PageShell>
  );
}
