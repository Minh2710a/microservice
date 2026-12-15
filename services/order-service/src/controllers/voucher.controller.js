import { inventory, InventoryUnavailableError } from '../config/inventoryClient.js';
import { shippingFor } from '../services/order.saga.js';
import { mockEnabled } from '../services/payment/index.js';
import {
  previewVouchers,
  listAvailableVouchers,
  listManagedVouchers,
  createVoucher,
  toggleVoucher,
  resetFlashVoucher,
} from '../services/voucher.service.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const serverError = (res, error, label) => {
  if (error instanceof InventoryUnavailableError) {
    return res.status(503).json({ success: false, code: 'INVENTORY_UNAVAILABLE', message: 'Inventory service is temporarily unavailable.' });
  }
  console.error(`[${label}]:`, error);
  return res.status(500).json({ success: false, message: 'Server error while handling vouchers.' });
};

/** GET /api/orders/vouchers/available */
export const getAvailableVouchers = async (req, res) => {
  try {
    return res.status(200).json({ success: true, vouchers: await listAvailableVouchers() });
  } catch (error) {
    return serverError(res, error, 'GetAvailableVouchers Controller Error');
  }
};

/**
 * POST /api/orders/vouchers/preview   { items: [{ sku_id, quantity }], voucher_codes: [...] }
 * Uses authoritative prices from inventory-service so the preview matches checkout to the exact đồng.
 */
export const previewVouchersHandler = async (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items : [];
  const voucherCodes = Array.isArray(req.body?.voucher_codes) ? req.body.voucher_codes : [];

  if (items.length === 0) {
    return res.status(200).json({ success: true, preview: { ok: true, applied: [], errors: [], total_discount: 0, package_discounts: {} } });
  }

  try {
    const skuIds = [...new Set(items.map((i) => String(i?.sku_id || '').trim()).filter(Boolean))];
    const snapshots = await inventory.getSkuSnapshots(skuIds);
    const bySku = new Map(snapshots.map((s) => [s.sku_id, s]));

    const groups = new Map();
    for (const item of items) {
      const snap = bySku.get(item.sku_id);
      const qty = Number(item.quantity);
      if (!snap || !Number.isInteger(qty) || qty < 1) continue;
      if (!groups.has(snap.seller_id)) {
        groups.set(snap.seller_id, { seller_id: snap.seller_id, seller_name: snap.seller_name, subtotal: 0 });
      }
      groups.get(snap.seller_id).subtotal += Number(snap.unit_price) * qty;
    }
    const packages = [...groups.values()].map((g) => ({ ...g, shipping: shippingFor(g.subtotal) }));

    const preview = await previewVouchers({ userId: req.user.userId, packages, voucherCodes });
    return res.status(200).json({ success: true, preview });
  } catch (error) {
    return serverError(res, error, 'PreviewVouchers Controller Error');
  }
};

/** GET /api/orders/seller/vouchers   (seller: own shop vouchers, admin: all vouchers) */
export const getManagedVouchers = async (req, res) => {
  try {
    const vouchers = await listManagedVouchers({ userId: req.user.userId, isAdmin: req.user.role === 'admin' });
    return res.status(200).json({ success: true, vouchers });
  } catch (error) {
    return serverError(res, error, 'GetManagedVouchers Controller Error');
  }
};

/** POST /api/orders/seller/vouchers */
export const createVoucherHandler = async (req, res) => {
  try {
    const result = await createVoucher({ user: req.user, body: req.body });
    if (result.errors) {
      return res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Please correct the highlighted fields.', errors: result.errors });
    }
    return res.status(201).json({ success: true, voucher: result.voucher });
  } catch (error) {
    return serverError(res, error, 'CreateVoucher Controller Error');
  }
};

/** PATCH /api/orders/seller/vouchers/:id/toggle */
export const toggleVoucherHandler = async (req, res) => {
  const { id } = req.params;
  if (!UUID_REGEX.test(id)) return res.status(404).json({ success: false, message: 'Voucher not found.' });

  try {
    const voucher = await toggleVoucher({ id, userId: req.user.userId, isAdmin: req.user.role === 'admin' });
    if (!voucher) return res.status(404).json({ success: false, message: 'Voucher not found.' });
    return res.status(200).json({ success: true, voucher });
  } catch (error) {
    return serverError(res, error, 'ToggleVoucher Controller Error');
  }
};

/** POST /api/orders/vouchers/demo/reset   { code?, remaining? }   (demo lab only) */
export const demoResetFlashVoucher = async (req, res) => {
  if (!mockEnabled()) return res.status(404).json({ success: false, message: 'Not found.' });

  const code = typeof req.body?.code === 'string' && req.body.code.trim() ? req.body.code.trim() : 'FLASH50';
  const remaining = Number(req.body?.remaining ?? 1);
  if (!Number.isInteger(remaining) || remaining < 1 || remaining > 100) {
    return res.status(400).json({ success: false, message: 'remaining must be an integer between 1 and 100.' });
  }

  try {
    const voucher = await resetFlashVoucher({ code, remaining });
    if (!voucher) return res.status(404).json({ success: false, message: `Flash coupon "${code}" not found.` });
    return res.status(200).json({ success: true, voucher });
  } catch (error) {
    return serverError(res, error, 'DemoResetFlashVoucher Controller Error');
  }
};
