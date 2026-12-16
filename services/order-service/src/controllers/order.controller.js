import { query } from '../config/db.js';
import { InventoryUnavailableError } from '../config/inventoryClient.js';
import {
  placeOrder,
  cancelOrder,
  expireOrder,
  SHIPPING_FEE,
  FREE_SHIPPING_THRESHOLD,
  RESERVATION_TTL_SECONDS,
} from '../services/order.saga.js';
import { getOrderDetail, listOrders } from '../services/order.repo.js';
import { claimKey, completeKey, releaseKey, hashRequest, IDEMPOTENCY_KEY_REGEX } from '../services/idempotency.service.js';
import { normalizeVoucherCodes } from '../services/voucher.service.js';
import { getPaymentConfig, simulatePayment, PaymentUnavailableError } from '../config/paymentClient.js';
import { mockEnabled } from '../config/demo.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PHONE_REGEX = /^\+?[0-9][0-9\s.-]{7,19}$/;
const MAX_DISTINCT_SKUS = 20;
const MAX_QTY_PER_SKU = 10;

const text = (value) => (typeof value === 'string' ? value.trim() : '');
const demoEnabled = () => mockEnabled();

const inventoryDown = (res) =>
  res.status(503).json({
    success: false,
    code: 'INVENTORY_UNAVAILABLE',
    message: 'Inventory service is temporarily unavailable. Please try again in a moment.',
  });

const serverError = (res, error, label) => {
  if (error instanceof PaymentUnavailableError) {
    return res.status(503).json({ success: false, code: 'PAYMENT_UNAVAILABLE', message: 'Payment service is temporarily unavailable. Please try again.' });
  }
  if (error instanceof InventoryUnavailableError) {
    console.error(`[${label}] ${error.message}`);
    return inventoryDown(res);
  }
  console.error(`[${label}]:`, error);
  return res.status(500).json({ success: false, message: 'Server error while handling order.' });
};

/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */

/** Returns { errors, value } with items merged and the address normalised (fixed key order). */
const validateCheckout = (body = {}, paymentMethods = []) => {
  const errors = {};

  // ---- items ----
  const merged = new Map();
  if (!Array.isArray(body.items) || body.items.length === 0) {
    errors.items = 'Your cart is empty.';
  } else if (body.items.length > MAX_DISTINCT_SKUS * 2) {
    errors.items = 'Too many items.';
  } else {
    for (const item of body.items) {
      const skuId = text(item?.sku_id);
      const quantity = Number(item?.quantity);
      if (!skuId || skuId.length > 64 || !Number.isInteger(quantity) || quantity < 1) {
        errors.items = 'Every item needs a sku_id and a whole quantity of at least 1.';
        break;
      }
      merged.set(skuId, (merged.get(skuId) || 0) + quantity);
    }
    if (!errors.items && merged.size > MAX_DISTINCT_SKUS) errors.items = `At most ${MAX_DISTINCT_SKUS} different products per order.`;
    if (!errors.items && [...merged.values()].some((q) => q > MAX_QTY_PER_SKU)) {
      errors.items = `At most ${MAX_QTY_PER_SKU} units of one product per order.`;
    }
  }

  // ---- payment method ----
  const paymentMethod = text(body.payment_method);
  if (!paymentMethods.includes(paymentMethod)) {
    errors.payment_method = `Payment method "${paymentMethod}" is not available. Available: ${paymentMethods.join(', ')}.`;
  }

  // ---- shipping address snapshot (the customer picks one from the auth-service address book) ----
  const raw = body.shipping_address || {};
  const address = {
    recipient_name: text(raw.recipient_name),
    phone: text(raw.phone),
    address_line: text(raw.address_line),
    ward: text(raw.ward) || null,
    district: text(raw.district) || null,
    city: text(raw.city),
    postal_code: text(raw.postal_code) || null,
    country: text(raw.country) || 'Vietnam',
  };
  if (!address.recipient_name) errors.shipping_address = 'Choose a delivery address.';
  else if (!PHONE_REGEX.test(address.phone)) errors.shipping_address = 'The delivery address needs a valid phone number.';
  else if (!address.address_line || !address.city) errors.shipping_address = 'The delivery address is incomplete.';
  else if (Object.values(address).some((v) => typeof v === 'string' && v.length > 255)) {
    errors.shipping_address = 'The delivery address is too long.';
  }

  const voucherCodes = normalizeVoucherCodes(body.voucher_codes);
  if (voucherCodes.length > 5) {
    errors.voucher_codes = 'At most 5 voucher codes can be applied per order.';
  }

  return {
    errors,
    value: {
      items: [...merged.entries()].map(([sku_id, quantity]) => ({ sku_id, quantity })),
      voucher_codes: voucherCodes,
      payment_method: paymentMethod,
      shipping_address: address,
    },
  };
};

/* ------------------------------------------------------------------ */
/* Handlers                                                            */
/* ------------------------------------------------------------------ */

/** GET /api/orders/config */
export const getConfig = async (req, res) => {
  try {
    const paymentConfig = await getPaymentConfig();
    return res.status(200).json({
      success: true,
      config: {
        currency: 'VND',
        shipping_fee: SHIPPING_FEE,
        free_shipping_threshold: FREE_SHIPPING_THRESHOLD,
        reservation_ttl_seconds: RESERVATION_TTL_SECONDS,
        payment_methods: paymentConfig.payment_methods.filter((method) => method !== 'mock' || demoEnabled()),
        demo_enabled: demoEnabled() && paymentConfig.demo_enabled,
      },
    });
  } catch (error) { return serverError(res, error, 'Payment Config'); }
};

/**
 * POST /api/orders/checkout        Header: Idempotency-Key: <uuid>
 *
 * Idempotency (see services/idempotency.service.js):
 *   first call            -> runs the saga, stores the response
 *   same key in flight    -> 409 IDEMPOTENCY_IN_PROGRESS
 *   same key, finished    -> the SAME response again (X-Idempotency-Replayed: true)
 *   same key, other body  -> 422 IDEMPOTENCY_PAYLOAD_MISMATCH
 */
export const checkout = async (req, res) => {
  const idempotencyKey = req.get('Idempotency-Key');
  if (!idempotencyKey || !IDEMPOTENCY_KEY_REGEX.test(idempotencyKey)) {
    return res.status(400).json({
      success: false,
      code: 'IDEMPOTENCY_KEY_REQUIRED',
      message: 'Send an Idempotency-Key header (8-100 chars: letters, digits, - or _).',
    });
  }

  let paymentConfig;
  try { paymentConfig = await getPaymentConfig(); }
  catch (error) { return serverError(res, error, 'Payment Config'); }
  const { errors, value } = validateCheckout(req.body, paymentConfig.payment_methods.filter((method) => method !== 'mock' || demoEnabled()));
  if (Object.keys(errors).length > 0) {
    return res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Please correct your order.', errors });
  }

  const userId = req.user.userId;
  const claim = await claimKey(userId, idempotencyKey, hashRequest(value));

  if (claim.state === 'IN_PROGRESS') {
    return res.status(409).json({
      success: false,
      code: 'IDEMPOTENCY_IN_PROGRESS',
      message: 'This order is already being processed. Please wait.',
    });
  }
  if (claim.state === 'MISMATCH') {
    return res.status(422).json({
      success: false,
      code: 'IDEMPOTENCY_PAYLOAD_MISMATCH',
      message: 'This Idempotency-Key was already used with a different order.',
    });
  }
  if (claim.state === 'COMPLETED') {
    res.set('X-Idempotency-Replayed', 'true');
    return res.status(claim.statusCode).json(claim.body);
  }

  const ownsKey = claim.state === 'NEW';
  try {
    const result = await placeOrder({
      userId,
      idempotencyKey,
      items: value.items,
      voucherCodes: value.voucher_codes,
      shippingAddress: value.shipping_address,
      paymentMethod: value.payment_method,
      ipAddress: req.ip,
    });

    if (ownsKey) {
      // Final answers (created / out of stock / price changed...) are replayable.
      // Infrastructure errors (5xx) free the key so the client can retry.
      if (result.statusCode < 500) await completeKey(userId, idempotencyKey, result.statusCode, result.body);
      else await releaseKey(userId, idempotencyKey);
    }
    return res.status(result.statusCode).json(result.body);
  } catch (error) {
    if (ownsKey) await releaseKey(userId, idempotencyKey);
    return serverError(res, error, 'Checkout Controller Error');
  }
};

/** GET /api/orders/my */
export const getMyOrders = async (req, res) => {
  try {
    return res.status(200).json({ success: true, orders: await listOrders(req.user.userId) });
  } catch (error) {
    return serverError(res, error, 'GetMyOrders Controller Error');
  }
};

/** GET /api/orders/:orderId */
export const getOrder = async (req, res) => {
  if (!UUID_REGEX.test(req.params.orderId)) {
    return res.status(404).json({ success: false, message: 'Order not found.' });
  }
  try {
    const order = await getOrderDetail(req.params.orderId, { userId: req.user.userId });
    if (!order) return res.status(404).json({ success: false, message: 'Order not found.' });
    return res.status(200).json({ success: true, order });
  } catch (error) {
    return serverError(res, error, 'GetOrder Controller Error');
  }
};

/**
 * POST /api/orders/:orderId/pay   { outcome: 'success' | 'failed' }
 * Ownership is verified here; payment-service processes the mock result.
 */
export const payOrder = async (req, res) => {
  const { orderId } = req.params;
  if (!demoEnabled()) return res.status(404).json({ success: false, message: 'Not found.' });
  if (!UUID_REGEX.test(orderId)) return res.status(404).json({ success: false, message: 'Order not found.' });

  const outcome = req.body?.outcome;
  if (!['success', 'failed'].includes(outcome)) {
    return res.status(400).json({ success: false, message: "outcome must be 'success' or 'failed'." });
  }

  try {
    const owned = await query('SELECT id, payment_method, payment_session_id, total_amount, currency FROM orders WHERE id = $1 AND user_id = $2', [orderId, req.user.userId]);
    if (owned.rowCount === 0) return res.status(404).json({ success: false, message: 'Order not found.' });
    if (owned.rows[0].payment_method !== 'mock') {
      return res.status(400).json({ success: false, code: 'NOT_MOCK_PAYMENT', message: 'This order is paid through its payment gateway.' });
    }

    const result = await simulatePayment(owned.rows[0], outcome);
    return res.status(result.statusCode).json(result.body);
  } catch (error) {
    return serverError(res, error, 'PayOrder Controller Error');
  }
};

/** POST /api/orders/:orderId/cancel */
export const cancelOrderHandler = async (req, res) => {
  const { orderId } = req.params;
  if (!UUID_REGEX.test(orderId)) return res.status(404).json({ success: false, message: 'Order not found.' });

  try {
    const result = await cancelOrder({ orderId, userId: req.user.userId });
    return res.status(result.statusCode).json(result.body);
  } catch (error) {
    return serverError(res, error, 'CancelOrder Controller Error');
  }
};

/** POST /api/orders/:orderId/demo/expire - fast-forward the 15 minute window (demo only). */
export const demoExpire = async (req, res) => {
  const { orderId } = req.params;
  if (!demoEnabled()) return res.status(404).json({ success: false, message: 'Not found.' });
  if (!UUID_REGEX.test(orderId)) return res.status(404).json({ success: false, message: 'Order not found.' });

  try {
    const owned = await query('SELECT id FROM orders WHERE id = $1 AND user_id = $2', [orderId, req.user.userId]);
    if (owned.rowCount === 0) return res.status(404).json({ success: false, message: 'Order not found.' });

    const expired = await expireOrder(orderId, { requireDue: false });
    if (!expired) {
      return res.status(409).json({ success: false, code: 'NOT_AWAITING_PAYMENT', message: 'This order is not waiting for payment.' });
    }
    return res.status(200).json({ success: true, order: await getOrderDetail(orderId, { userId: req.user.userId }) });
  } catch (error) {
    return serverError(res, error, 'DemoExpire Controller Error');
  }
};

