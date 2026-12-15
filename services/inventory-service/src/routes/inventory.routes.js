import { Router } from 'express';
import {
  getSkus,
  getSkuById,
  flashSaleReset,
  getSellerItems,
  restock,
  updateImage,
  removeSku,
} from '../controllers/inventory.controller.js';
import { verifyAccessToken } from '../middleware/auth.middleware.js';
import { requireRole } from '../middleware/rbac.middleware.js';

const router = Router();

// Public catalogue snapshot (price + live stock)
router.get('/skus', getSkus);
router.get('/skus/:skuId', getSkuById);

// Seller Central: own stock, low-stock alerts, restock
router.get('/seller/items', verifyAccessToken, requireRole('seller', 'admin'), getSellerItems);
router.post('/seller/skus/:skuId/restock', verifyAccessToken, requireRole('seller', 'admin'), restock);
router.patch('/seller/skus/:skuId/image', verifyAccessToken, requireRole('seller', 'admin'), updateImage);
router.delete('/seller/skus/:skuId', verifyAccessToken, requireRole('seller', 'admin'), removeSku);

// Demo tooling for the flash-sale simulator
router.post('/demo/flash-sale-reset', verifyAccessToken, flashSaleReset);

export default router;
