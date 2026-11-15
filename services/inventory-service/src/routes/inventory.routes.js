import { Router } from 'express';
import { getSkus, getSkuById, flashSaleReset } from '../controllers/inventory.controller.js';
import { verifyAccessToken } from '../middleware/auth.middleware.js';

const router = Router();

// Public catalogue snapshot (price + live stock)
router.get('/skus', getSkus);
router.get('/skus/:skuId', getSkuById);

// Demo tooling for the flash-sale simulator
router.post('/demo/flash-sale-reset', verifyAccessToken, flashSaleReset);

export default router;
