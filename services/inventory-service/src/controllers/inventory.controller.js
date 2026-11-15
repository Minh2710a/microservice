import { listSkus, getSku, resetFlashSale } from '../services/inventory.service.js';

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
 * re-run. Never available in production.
 */
export const flashSaleReset = async (req, res) => {
  if (process.env.NODE_ENV === 'production' || process.env.ENABLE_DEMO_ENDPOINTS === 'false') {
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
