import { listSkus, getSku, resetFlashSale, listSellerItems, restockSku, updateSkuImage, deleteSku } from '../services/inventory.service.js';

const serverError = (res, error, label) => {
  console.error(`[${label}]:`, error);
  return res.status(500).json({ success: false, message: 'Server error while handling inventory.' });
};

/** GET /api/inventory/skus */
export const getSkus = async (req, res) => {
  try {
    return res.status(200).json({ success: true, skus: await listSkus() });
  } catch (error) {
    return serverError(res, error, 'GetSkus Controller Error');
  }
};

/** GET /api/inventory/skus/:skuId */
export const getSkuById = async (req, res) => {
  try {
    const sku = await getSku(req.params.skuId);
    if (!sku) return res.status(404).json({ success: false, message: 'SKU not found.' });
    return res.status(200).json({ success: true, sku });
  } catch (error) {
    return serverError(res, error, 'GetSku Controller Error');
  }
};

/**
 * POST /api/inventory/demo/flash-sale-reset   { sku_id, stock }
 * Demo only: puts a flash-sale SKU back to `stock` units so the concurrency simulator can be
 * re-run. Disabled in production unless ENABLE_DEMO_ENDPOINTS=true is explicitly set.
 */
const demoEnabled = () =>
  process.env.ENABLE_DEMO_ENDPOINTS === 'true' ||
  (process.env.NODE_ENV !== 'production' && process.env.ENABLE_DEMO_ENDPOINTS !== 'false');

export const flashSaleReset = async (req, res) => {
  if (!demoEnabled()) {
    return res.status(404).json({ success: false, message: 'Not found.' });
  }

  const skuId = typeof req.body?.sku_id === 'string' ? req.body.sku_id.trim() : '';
  const stock = Number(req.body?.stock ?? 1);
  if (!skuId || !Number.isInteger(stock) || stock < 0 || stock > 1000) {
    return res.status(400).json({ success: false, message: 'sku_id and an integer stock between 0 and 1000 are required.' });
  }

  try {
    const sku = await resetFlashSale(skuId, stock);
    if (!sku) return res.status(404).json({ success: false, message: 'Flash-sale SKU not found.' });
    return res.status(200).json({ success: true, sku });
  } catch (error) {
    return serverError(res, error, 'FlashSaleReset Controller Error');
  }
};

/** GET /api/inventory/seller/items?lowStockOnly=true   (seller: own SKUs, admin: all) */
export const getSellerItems = async (req, res) => {
  try {
    const items = await listSellerItems({
      userId: req.user.userId,
      isAdmin: req.user.role === 'admin',
      lowStockOnly: req.query.lowStockOnly === 'true',
    });
    return res.status(200).json({ success: true, items });
  } catch (error) {
    return serverError(res, error, 'GetSellerItems Controller Error');
  }
};

/** POST /api/inventory/seller/skus/:skuId/restock   { quantity_add?, low_stock_threshold? } */
export const restock = async (req, res) => {
  try {
    const result = await restockSku({
      skuId: req.params.skuId,
      userId: req.user.userId,
      isAdmin: req.user.role === 'admin',
      quantityAdd: req.body?.quantity_add ?? 0,
      lowStockThreshold: req.body?.low_stock_threshold ?? null,
    });
    if (result.error) {
      return res.status(result.error.status).json({ success: false, code: result.error.code, message: result.error.message });
    }
    return res.status(200).json({ success: true, sku: result.sku });
  } catch (error) {
    return serverError(res, error, 'Restock Controller Error');
  }
};

/** PATCH /api/inventory/seller/skus/:skuId/image   { thumbnail_url } */
export const updateImage = async (req, res) => {
  try {
    const result = await updateSkuImage({
      skuId: req.params.skuId,
      userId: req.user.userId,
      isAdmin: req.user.role === 'admin',
      thumbnailUrl: req.body?.thumbnail_url ?? '',
    });
    if (result.error) {
      return res.status(result.error.status).json({ success: false, code: result.error.code, message: result.error.message });
    }
    return res.status(200).json({ success: true, sku: result.sku });
  } catch (error) {
    return serverError(res, error, 'UpdateImage Controller Error');
  }
};

/** DELETE /api/inventory/seller/skus/:skuId */
export const removeSku = async (req, res) => {
  try {
    const result = await deleteSku({
      skuId: req.params.skuId,
      userId: req.user.userId,
      isAdmin: req.user.role === 'admin',
    });
    if (result.error) {
      return res.status(result.error.status).json({ success: false, code: result.error.code, message: result.error.message });
    }
    return res.status(200).json({ success: true, deleted: result.deleted });
  } catch (error) {
    return serverError(res, error, 'DeleteSku Controller Error');
  }
};
