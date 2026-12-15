import { Router } from 'express';
import { resolveCartOwner, requireUser } from '../middleware/identity.middleware.js';
import {
  getCart,
  addItem,
  updateItemQty,
  removeItem,
  clearCart,
  mergeGuestCart,
  saveForLater,
  moveToCart,
  removeSavedItem,
  acceptPriceChanges,
} from '../controllers/cart.controller.js';

const router = Router();

router.use(resolveCartOwner);

router.get('/', getCart); // gio hang + saved + canh bao gia/ton kho
router.delete('/', clearCart); // xoa sach gio hang (sau khi dat don checkout)
router.post('/items', addItem); // { productId, sku, qty }
router.patch('/items/:sku', updateItemQty); // { qty }
router.delete('/items/:sku', removeItem);
router.post('/merge', requireUser, mergeGuestCart); // goi ngay sau khi dang nhap
router.post('/items/:sku/save-for-later', saveForLater);
router.post('/saved/:sku/move-to-cart', moveToCart);
router.delete('/saved/:sku', removeSavedItem);
router.post('/accept-price-changes', acceptPriceChanges); // cap nhat priceAtAdd theo gia moi

export default router;
