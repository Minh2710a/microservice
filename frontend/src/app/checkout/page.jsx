'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import api from '@/lib/axios';
import { inventoryApi, orderApi } from '@/lib/servicesApi';
import { useAuth } from '@/context/AuthContext';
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

  const [config, setConfig] = useState(null);
  const [skus, setSkus] = useState([]);
  const [addresses, setAddresses] = useState([]);
  const [availableVouchers, setAvailableVouchers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [cart, setCart] = useState({});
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
  const [lastKey, setLastKey] = useState('');

  const [multiClick, setMultiClick] = useState(null);
  const [flash, setFlash] = useState({ running: false, count: 50, result: null });
  const [flashCoupon, setFlashCoupon] = useState({ running: false, count: 20, result: null });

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
        if (!cancelled) setLoadError(getErrorMessage(err, 'Unable to load the shop. Are inventory-service and order-service running?'));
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

  const items = useMemo(
    () => Object.entries(cart).filter(([, q]) => q > 0).map(([sku_id, quantity]) => ({ sku_id, quantity })),
    [cart]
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
    setLastKey(keyRef.current.key);
    return keyRef.current.key;
  };

  const setQty = (skuId, delta) =>
    setCart((prev) => {
      const sku = skuById.get(skuId);
      const max = Math.min(MAX_QTY, sku?.available_stock ?? MAX_QTY);
      const next = Math.min(Math.max((prev[skuId] || 0) + delta, 0), max);
      return { ...prev, [skuId]: next };
    });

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

  const checkoutRequest = (body, key) =>
    orderApi.post('/api/orders/checkout', body, { headers: { 'Idempotency-Key': key }, validateStatus: () => true });

  const validateBeforeSend = () => {
    if (items.length === 0) return 'Add at least one product to your cart.';
    if (!address) return 'Choose a delivery address (add one in Settings first).';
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
      const response = await checkoutRequest(payload, key);
      if (response.status === 201 || response.status === 200) {
        keyRef.current = { signature: '', key: '' };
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

  /** Idempotency demo: the same request 5 times at the same instant => ONE order. */
  const clickFiveTimes = async () => {
    const problem = validateBeforeSend();
    if (problem) return setError(problem);

    setError('');
    setMultiClick({ running: true });
    const key = keyFor();
    const responses = await Promise.all(Array.from({ length: 5 }, () => checkoutRequest(payload, key).catch(() => null)));
    const orderIds = new Set(responses.map((r) => r?.data?.order?.id).filter(Boolean));
    setMultiClick({
      running: false,
      sent: responses.length,
      created: responses.filter((r) => r?.status === 201).length,
      replayed: responses.filter((r) => r?.headers?.['x-idempotency-replayed'] === 'true').length,
      inProgress: responses.filter((r) => r?.data?.code === 'IDEMPOTENCY_IN_PROGRESS').length,
      orderIds: [...orderIds],
    });
    loadStockAndVouchers().catch(() => {});
  };

  /** Flash sale demo: stock = 1, N customers click in the same millisecond => exactly ONE wins. */
  const runFlashSale = async () => {
    const flashSku = skus.find((s) => s.is_flash_sale);
    if (!flashSku) return setError('No flash-sale product found.');
    if (!address) return setError('Choose a delivery address first.');

    setError('');
    setFlash((f) => ({ ...f, running: true, result: null }));
    try {
      await inventoryApi.post('/api/inventory/demo/flash-sale-reset', { sku_id: flashSku.sku_id, stock: 1 });

      const body = {
        items: [{ sku_id: flashSku.sku_id, quantity: 1 }],
        voucher_codes: [],
        payment_method: paymentMethod || 'mock',
        shipping_address: toSnapshot(address),
      };
      const started = performance.now();
      const responses = await Promise.all(
        Array.from({ length: flash.count }, () => checkoutRequest(body, newKey()).catch(() => null))
      );
      const elapsed = Math.round(performance.now() - started);

      const count = (fn) => responses.filter((r) => r && fn(r)).length;
      const winner = responses.find((r) => r?.status === 201);
      setFlash((f) => ({
        ...f,
        running: false,
        result: {
          sent: responses.length,
          success: count((r) => r.status === 201),
          soldOut: count((r) => r.data?.code === 'OUT_OF_STOCK'),
          limited: count((r) => r.status === 429),
          other: count((r) => r.status !== 201 && r.data?.code !== 'OUT_OF_STOCK' && r.status !== 429),
          elapsed,
          orderId: winner?.data?.order?.id,
        },
      }));
      await loadStockAndVouchers();
    } catch (err) {
      setFlash((f) => ({ ...f, running: false }));
      setError(getErrorMessage(err, 'Flash sale simulation failed.'));
    }
  };

  /** Flash coupon demo: FLASH50 has 1 use left, N buyers race with plentiful stock => exactly ONE gets the coupon. */
  const runFlashCoupon = async () => {
    const plentifulSku = skus.find((s) => !s.is_flash_sale && s.available_stock >= flashCoupon.count && s.unit_price >= 100000) || skus.find((s) => !s.is_flash_sale && s.available_stock > 0);
    if (!plentifulSku) return setError('No in-stock product found for the flash coupon test.');
    if (!address) return setError('Choose a delivery address first.');

    setError('');
    setFlashCoupon((f) => ({ ...f, running: true, result: null }));
    try {
      await orderApi.post('/api/orders/vouchers/demo/reset', { code: 'FLASH50', remaining: 1 });

      const body = {
        items: [{ sku_id: plentifulSku.sku_id, quantity: 1 }],
        voucher_codes: ['FLASH50'],
        payment_method: paymentMethod || 'mock',
        shipping_address: toSnapshot(address),
      };
      const started = performance.now();
      const responses = await Promise.all(
        Array.from({ length: flashCoupon.count }, () => checkoutRequest(body, newKey()).catch(() => null))
      );
      const elapsed = Math.round(performance.now() - started);

      const count = (fn) => responses.filter((r) => r && fn(r)).length;
      const winner = responses.find((r) => r?.status === 201);
      setFlashCoupon((f) => ({
        ...f,
        running: false,
        result: {
          sent: responses.length,
          success: count((r) => r.status === 201),
          exhausted: count((r) => r.data?.code === 'VOUCHER_EXHAUSTED'),
          other: count((r) => r.status !== 201 && r.data?.code !== 'VOUCHER_EXHAUSTED'),
          elapsed,
          orderId: winner?.data?.order?.id,
        },
      }));
      await loadStockAndVouchers();
    } catch (err) {
      setFlashCoupon((f) => ({ ...f, running: false }));
      setError(getErrorMessage(err, 'Flash coupon simulation failed. Did you run npm run order:init-db?'));
    }
  };

  const hasFlash = skus.some((s) => s.is_flash_sale);
  const hasFlashVoucher = availableVouchers.some((v) => v.code === 'FLASH50' || v.is_flash_coupon);

  return (
    <PageShell active="checkout" breadcrumb="Checkout" title="Checkout">
      {authLoading || loading ? (
        <p className="muted" role="status">Loading the shop…</p>
      ) : !user ? (
        <Link className="text-link" href="/signin?redirect=/checkout">Sign in to continue →</Link>
      ) : loadError ? (
        <div className={`${styles.notice} ${styles.noticeError}`} role="alert">{loadError}</div>
      ) : (
        <div className={styles.stack}>
          <div className={styles.grid}>
            {/* ------------------------------ products ------------------------------ */}
            <section className={styles.card} aria-labelledby="products-heading">
              <div className={styles.cardHeader}>
                <div>
                  <h2 id="products-heading">Products</h2>
                  <p className={styles.hint}>Orders are split automatically into one package per seller.</p>
                </div>
              </div>

              {skus.length === 0 ? (
                <p className={styles.empty}>No products yet. Run <code>npm run inventory:init-db</code>.</p>
              ) : (
                [...new Set(skus.map((s) => s.seller_id))].map((sellerId) => {
                  const sellerSkus = skus.filter((s) => s.seller_id === sellerId);
                  return (
                    <div key={sellerId} className={styles.sellerGroup}>
                      <div className={styles.sellerName}>{sellerSkus[0].seller_name}</div>
                      {sellerSkus.map((sku) => {
                        const qty = cart[sku.sku_id] || 0;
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
                            <div className={styles.price}>{formatVnd(sku.unit_price)}</div>
                            <div className={styles.qty} aria-label={`Quantity of ${sku.product_title}`}>
                              <button type="button" onClick={() => setQty(sku.sku_id, -1)} disabled={qty === 0} aria-label="Decrease">−</button>
                              <span>{qty}</span>
                              <button
                                type="button"
                                onClick={() => setQty(sku.sku_id, 1)}
                                disabled={soldOut || qty >= Math.min(MAX_QTY, sku.available_stock)}
                                aria-label="Increase"
                              >
                                +
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })
              )}
            </section>

            {/* ------------------------------ summary ------------------------------ */}
            <div className={styles.stack}>
              <section className={styles.card} aria-labelledby="delivery-heading">
                <h2 id="delivery-heading">Delivery address</h2>
                {addresses.length === 0 ? (
                  <p className={styles.empty}>
                    You have no saved address. <Link href="/account">Add one in Settings</Link> first.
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
                          style={{ padding: '6px 10px', fontSize: 12 }}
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

                {packages.length === 0 ? (
                  <p className={styles.empty}>Your cart is empty.</p>
                ) : (
                  packages.map((pkg, index) => (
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
                  ))
                )}

                {discount > 0 && (
                  <div className={styles.summaryRow} style={{ color: '#25603a', fontWeight: 600 }}>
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

          {/* ------------------------------ demo lab (admin only) ------------------------------ */}
          {config?.demo_enabled && user?.role === 'admin' && (
            <section className={styles.demoBox} aria-labelledby="lab-heading">
              <h2 id="lab-heading">🧪 Demo lab</h2>
              <p className={styles.hint}>These tools exist only in development.</p>

              <h3 style={{ marginTop: 16, fontSize: 14 }}>1 · Idempotency-Key — bad network, impatient customer</h3>
              <p className={styles.hint}>
                Sends your current cart <strong>5 times at once</strong> with the same key
                {lastKey ? <> (<code>{lastKey.slice(0, 8)}…</code>)</> : null}. Only one order may be created.
              </p>
              <div className={styles.btnRow}>
                <button type="button" className={styles.btn} onClick={clickFiveTimes} disabled={placing || multiClick?.running}>
                  {multiClick?.running ? 'Sending…' : 'Click “Pay” 5 times'}
                </button>
              </div>
              {multiClick && !multiClick.running && (
                <div className={styles.simResult}>
                  <div className={styles.simStat}><strong>{multiClick.sent}</strong><span>requests sent</span></div>
                  <div className={styles.simStat}><strong>{multiClick.created}</strong><span>created (201)</span></div>
                  <div className={styles.simStat}><strong>{multiClick.replayed}</strong><span>replayed answers</span></div>
                  <div className={styles.simStat}><strong>{multiClick.inProgress}</strong><span>“in progress” (409)</span></div>
                  <div className={styles.simStat}><strong>{multiClick.orderIds.length}</strong><span>distinct orders</span></div>
                  {multiClick.orderIds[0] && (
                    <Link className={styles.btn} href={`/orders/${multiClick.orderIds[0]}`}>Open the order →</Link>
                  )}
                </div>
              )}

              <h3 style={{ marginTop: 22, fontSize: 14 }}>2 · Flash sale — one headphone, many buyers</h3>
              <p className={styles.hint}>
                Resets the flash-sale item to <strong>1 unit</strong>, then fires all requests at the same instant. The
                Redis Lua script lets exactly one through; everybody else is stopped before reaching NeonDB.
              </p>
              <div className={styles.btnRow} style={{ alignItems: 'center' }}>
                <label className={styles.hint} htmlFor="flash-count">Concurrent buyers</label>
                <input
                  id="flash-count"
                  type="number"
                  min={2}
                  max={100}
                  value={flash.count}
                  onChange={(e) => setFlash((f) => ({ ...f, count: Math.min(100, Math.max(2, Number(e.target.value) || 2)) }))}
                  style={{ width: 84, padding: '9px 14px', border: '1px solid rgba(148, 163, 184, 0.42)', borderRadius: 9999, background: 'rgba(255, 255, 255, 0.78)' }}
                />
                <button type="button" className={styles.btn} onClick={runFlashSale} disabled={flash.running || !hasFlash || !address}>
                  {flash.running ? 'Firing…' : 'Run flash sale'}
                </button>
              </div>
              {flash.result && (
                <div className={styles.simResult}>
                  <div className={styles.simStat}><strong>{flash.result.sent}</strong><span>requests</span></div>
                  <div className={styles.simStat}><strong style={{ color: '#25603a' }}>{flash.result.success}</strong><span>got the item (201)</span></div>
                  <div className={styles.simStat}><strong style={{ color: '#a12622' }}>{flash.result.soldOut}</strong><span>sold out (409)</span></div>
                  <div className={styles.simStat}><strong>{flash.result.limited}</strong><span>rate limited (429)</span></div>
                  <div className={styles.simStat}><strong>{flash.result.other}</strong><span>other</span></div>
                  <div className={styles.simStat}><strong>{flash.result.elapsed} ms</strong><span>total time</span></div>
                  {flash.result.orderId && (
                    <Link className={styles.btn} href={`/orders/${flash.result.orderId}`}>Open the winning order →</Link>
                  )}
                </div>
              )}

              <h3 style={{ marginTop: 22, fontSize: 14 }}>3 · Flash coupon — one FLASH50 use left, many buyers</h3>
              <p className={styles.hint}>
                Resets <code>FLASH50</code> to <strong>1 remaining use</strong>, then fires concurrent checkouts. Redis Lua
                <code>claimVouchers</code> lets exactly one buyer apply the coupon and automatically releases stock for losers.
              </p>
              <div className={styles.btnRow} style={{ alignItems: 'center' }}>
                <label className={styles.hint} htmlFor="flash-coupon-count">Concurrent buyers</label>
                <input
                  id="flash-coupon-count"
                  type="number"
                  min={2}
                  max={50}
                  value={flashCoupon.count}
                  onChange={(e) => setFlashCoupon((f) => ({ ...f, count: Math.min(50, Math.max(2, Number(e.target.value) || 2)) }))}
                  style={{ width: 84, padding: '9px 14px', border: '1px solid rgba(148, 163, 184, 0.42)', borderRadius: 9999, background: 'rgba(255, 255, 255, 0.78)' }}
                />
                <button type="button" className={styles.btn} onClick={runFlashCoupon} disabled={flashCoupon.running || !hasFlashVoucher || !address}>
                  {flashCoupon.running ? 'Firing…' : 'Run flash coupon'}
                </button>
              </div>
              {flashCoupon.result && (
                <div className={styles.simResult}>
                  <div className={styles.simStat}><strong>{flashCoupon.result.sent}</strong><span>requests</span></div>
                  <div className={styles.simStat}><strong style={{ color: '#25603a' }}>{flashCoupon.result.success}</strong><span>got FLASH50 (201)</span></div>
                  <div className={styles.simStat}><strong style={{ color: '#a12622' }}>{flashCoupon.result.exhausted}</strong><span>exhausted (409)</span></div>
                  <div className={styles.simStat}><strong>{flashCoupon.result.other}</strong><span>other</span></div>
                  <div className={styles.simStat}><strong>{flashCoupon.result.elapsed} ms</strong><span>total time</span></div>
                  {flashCoupon.result.orderId && (
                    <Link className={styles.btn} href={`/orders/${flashCoupon.result.orderId}`}>Open the winning order →</Link>
                  )}
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </PageShell>
  );
}
