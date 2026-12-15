'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import api from '@/lib/axios';
import { inventoryApi, orderApi } from '@/lib/servicesApi';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/context/CartContext';
import { useUserCart } from '@/lib/cartStore';
import { formatVnd, getErrorMessage } from '@/lib/format';
import PageShell from '@/components/orders/PageShell';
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
  const { cart, addItem, clear } = useUserCart(user?.id);
  const { items: cartServiceItems, removeItem: removeCartServiceItem } = useCart();

  const [config, setConfig] = useState(null);
  const [skus, setSkus] = useState([]);
  const [addresses, setAddresses] = useState([]);
  const [availableVouchers, setAvailableVouchers] = useState([]);
  const [loading, setLoading] = useState(true);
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
      orderApi.get('/api/orders/vouchers/available').catch(() => ({ data: { vouchers: [] } })),
    ]);
    setSkus(inv.data.skus || []);
    setAvailableVouchers(vRes.data.vouchers || []);
  }, []);

  useEffect(() => {
    if (authLoading || !user) return;
    let cancelled = false;

    Promise.all([
      orderApi.get('/api/orders/config'),
      inventoryApi.get('/api/inventory/skus'),
      api.get('/api/auth/addresses'),
      orderApi.get('/api/orders/vouchers/available').catch(() => ({ data: { vouchers: [] } })),
    ])
      .then(([cfg, inv, addr, vRes]) => {
        if (cancelled) return;
        setConfig(cfg.data.config);
        setSkus(inv.data.skus || []);
        setAvailableVouchers(vRes.data.vouchers || []);
        const list = addr.data.addresses || [];
        setAddresses(list);
        setAddressId((list.find((a) => a.is_default) || list[0] || {}).id || '');
        setPaymentMethod(cfg.data.config.payment_methods.includes('mock') ? 'mock' : cfg.data.config.payment_methods[0] || '');
      })
      .catch((err) => {
        if (!cancelled) setLoadError(getErrorMessage(err, 'Unable to load checkout. Are inventory-service and order-service running?'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authLoading, user]);

  const skuById = useMemo(() => new Map(skus.map((s) => [s.sku_id, s])), [skus]);
  const address = addresses.find((a) => a.id === addressId) || null;

  // ONLY items that the signed-in user explicitly added to their cart
  const items = useMemo(
    () =>
      Object.entries(cart)
        .filter(([skuId, q]) => q > 0 && skuById.has(skuId))
        .map(([sku_id, quantity]) => ({ sku_id, quantity })),
    [cart, skuById]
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
  }, [user, items, voucherCodes]);

  // Same split + fee rule as the server (the server stays the authority on prices)
  const packages = useMemo(() => {
    const groups = new Map();
    for (const item of items) {
      const sku = skuById.get(item.sku_id);
      if (!sku) continue;
      if (!groups.has(sku.seller_id)) groups.set(sku.seller_id, { seller_id: sku.seller_id, seller_name: sku.seller_name, lines: [], subtotal: 0 });
      const group = groups.get(sku.seller_id);
      group.lines.push({ sku, quantity: item.quantity });
      group.subtotal += sku.unit_price * item.quantity;
    }
    return [...groups.values()].map((g) => ({
      ...g,
      shipping: g.subtotal >= (config?.free_shipping_threshold ?? 0) ? 0 : config?.shipping_fee ?? 0,
    }));
  }, [items, skuById, config]);

  const subtotal = packages.reduce((s, p) => s + p.subtotal, 0);
  const shipping = packages.reduce((s, p) => s + p.shipping, 0);
  const discount = voucherPreview.total_discount || 0;
  const total = Math.max(0, subtotal + shipping - discount);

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
    if (items.length === 0) return 'Add at least one product to your cart first.';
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
        clear();
        const orderedSkus = new Set(items.map((it) => it.sku_id));
        const toRemove = cartServiceItems.filter((it) => orderedSkus.has(it.sku));
        await Promise.allSettled(toRemove.map((it) => removeCartServiceItem(it.sku)));
        return router.push(`/orders/${response.data.order.id}`);
      }

      if (response.status < 500 && response.data?.code !== 'IDEMPOTENCY_IN_PROGRESS') {
        keyRef.current = { signature: '', key: '' };
      }
      setError(response.data?.message || 'Could not place the order.');
      return loadStockAndVouchers().catch(() => {});
    } catch (err) {
      return setError(getErrorMessage(err));
    } finally {
      setPlacing(false);
    }
  };

  return (
    <PageShell active="checkout" breadcrumb="Checkout" title="Checkout">
      {authLoading || loading ? (
        <p className="muted" role="status">Loading your cart…</p>
      ) : !user ? (
        <Link className="text-link" href="/signin?redirect=/checkout">Sign in to continue →</Link>
      ) : loadError ? (
        <div className={`${styles.notice} ${styles.noticeError}`} role="alert">{loadError}</div>
      ) : items.length === 0 ? (
        <section className={styles.card} style={{ textAlign: 'center', padding: '52px 28px' }}>
          <div style={{ fontSize: 42, marginBottom: 12 }}>🛒</div>
          <h2>Your checkout cart is empty</h2>
          <p className={styles.hint} style={{ maxWidth: 420, margin: '8px auto 0', fontSize: 13 }}>
            Browse Apple devices, gourmet chocolate, drinks and electronics on the Home storefront and click <strong>Add to cart</strong>.
          </p>
          <div className={styles.btnRow} style={{ justifyContent: 'center', marginTop: 22 }}>
            <Link className={`${styles.btn} ${styles.btnPrimary}`} href="/">
              Browse products on Home →
            </Link>
          </div>
        </section>
      ) : (
        <div className={styles.grid}>
          {/* ------------------------------ cart items ------------------------------ */}
          <section className={styles.card} aria-labelledby="products-heading">
            <div className={styles.cardHeader}>
              <div>
                <h2 id="products-heading">Items in your cart</h2>
                <p className={styles.hint}>Orders are split automatically into one package per seller.</p>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <Link href="/" className={styles.btn} style={{ padding: '7px 14px', fontSize: 12 }}>
                  + Add more items
                </Link>
                <button type="button" className={`${styles.btn} ${styles.btnDanger}`} style={{ padding: '7px 14px', fontSize: 12 }} onClick={clear}>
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
                    <div key={sku.sku_id} className={styles.line}>
                      <div className={styles.lineMain}>
                        <div className={styles.title}>
                          <Link href={`/products/${sku.spu_id}`}>{sku.product_title}</Link>
                          {sku.is_flash_sale && <span className={`${styles.badge} ${styles.flash}`}>Flash sale</span>}
                        </div>
                        <div className={styles.meta}>
                          {sku.variant_label} ·{' '}
                          {soldOut ? <strong style={{ color: '#a12622' }}>Sold out</strong> : `${sku.available_stock} in stock`}
                        </div>
                      </div>
                      <div className={styles.price}>{formatVnd(sku.unit_price * quantity)}</div>
                      <div className={styles.qty} aria-label={`Quantity of ${sku.product_title}`}>
                        <button type="button" onClick={() => addItem(sku.sku_id, -1, sku.available_stock)} aria-label="Decrease">−</button>
                        <span>{quantity}</span>
                        <button
                          type="button"
                          onClick={() => addItem(sku.sku_id, 1, sku.available_stock)}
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

          {/* ------------------------------ summary ------------------------------ */}
          <div className={styles.stack}>
            <section className={styles.card} aria-labelledby="delivery-heading">
              <h2 id="delivery-heading">Delivery address</h2>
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
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => toggleCode(v.code)}
                        disabled={v.remaining_uses <= 0 && !active}
                        className={`${styles.btn} ${active ? styles.btnPrimary : ''}`}
                        style={{ padding: '6px 12px', fontSize: 12 }}
                        title={`${v.title} · min ${formatVnd(v.min_order_amount)} · ${v.remaining_uses} left`}
                      >
                        {active ? '✓ ' : '+ '}{v.code}
                        <span style={{ opacity: 0.75, marginLeft: 4 }}>({v.remaining_uses})</span>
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
                disabled={placing || items.length === 0}
              >
                {placing ? 'Placing order…' : `Place order · ${formatVnd(total)}`}
              </button>
              <p className={styles.hint}>
                Your items &amp; vouchers are reserved for {Math.round((config?.reservation_ttl_seconds || 900) / 60)} minutes while you pay.
              </p>
            </section>
          </div>
        </div>
      )}
    </PageShell>
  );
}
