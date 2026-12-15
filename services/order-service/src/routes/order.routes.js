import { Router } from 'express';
import {
  getConfig,
  checkout,
  getMyOrders,
  getOrder,
  payOrder,
  cancelOrderHandler,
  demoExpire,
  vnpayReturn,
  vnpayIpn,
} from '../controllers/order.controller.js';
import { verifyAccessToken } from '../middleware/auth.middleware.js';
import { requireRole } from '../middleware/rbac.middleware.js';
import { getDashboard, listSubOrders, updateSubOrderStatus } from '../controllers/sellerOrder.controller.js';
import {
  getAvailableVouchers,
  previewVouchersHandler,
  getManagedVouchers,
  createVoucherHandler,
  toggleVoucherHandler,
  demoResetFlashVoucher,
} from '../controllers/voucher.controller.js';
import {
  createReturnRequest,
  listMyReturns,
  shipReturnBack,
  openDispute,
  listSellerReturns,
  sellerReturnDecision,
  sellerReceiveAndRefund,
  listAdminDisputes,
  resolveDispute,
} from '../controllers/return.controller.js';
import { rateLimit, userIdKey } from '../middleware/rateLimit.middleware.js';

const router = Router();

// Spam protection for the order API (generous: the flash-sale simulator fires many at once)
const checkoutLimiter = rateLimit({
  name: 'checkout',
  windowSeconds: 60,
  max: Number(process.env.CHECKOUT_RATE_LIMIT_PER_MINUTE) || 120,
  keyGenerator: userIdKey,
  message: 'Too many order attempts. Please slow down and try again in a moment.',
});
const orderActionLimiter = rateLimit({
  name: 'order-action',
  windowSeconds: 60,
  max: 60,
  keyGenerator: userIdKey,
});

// Public
router.get('/config', getConfig);
router.get('/vouchers/available', getAvailableVouchers);
router.get('/payments/vnpay/return', vnpayReturn);
router.get('/payments/vnpay/ipn', vnpayIpn);

// Authenticated customer
router.post('/vouchers/preview', verifyAccessToken, previewVouchersHandler);
router.post('/vouchers/demo/reset', verifyAccessToken, demoResetFlashVoucher);
router.post('/checkout', verifyAccessToken, checkoutLimiter, checkout);
router.get('/my', verifyAccessToken, getMyOrders);

// Seller Central (fulfilment state machine + dashboard + vouchers). Declared before '/:orderId' on purpose.
router.get('/seller/dashboard', verifyAccessToken, requireRole('seller', 'admin'), getDashboard);
router.get('/seller/sub-orders', verifyAccessToken, requireRole('seller', 'admin'), listSubOrders);
router.patch(
  '/seller/sub-orders/:subOrderId/status',
  verifyAccessToken,
  requireRole('seller', 'admin'),
  orderActionLimiter,
  updateSubOrderStatus
);
router.get('/seller/vouchers', verifyAccessToken, requireRole('seller', 'admin'), getManagedVouchers);
router.post('/seller/vouchers', verifyAccessToken, requireRole('seller', 'admin'), orderActionLimiter, createVoucherHandler);
router.patch('/seller/vouchers/:id/toggle', verifyAccessToken, requireRole('seller', 'admin'), orderActionLimiter, toggleVoucherHandler);

// Feature 8: Returns, Refunds & A-to-Z Guarantee (declared before '/:orderId')
router.post('/returns', verifyAccessToken, orderActionLimiter, createReturnRequest);
router.get('/returns/my', verifyAccessToken, listMyReturns);
router.patch('/returns/:id/ship', verifyAccessToken, orderActionLimiter, shipReturnBack);
router.post('/returns/:id/dispute', verifyAccessToken, orderActionLimiter, openDispute);
router.get('/seller/returns', verifyAccessToken, requireRole('seller', 'admin'), listSellerReturns);
router.patch('/seller/returns/:id/decision', verifyAccessToken, requireRole('seller', 'admin'), orderActionLimiter, sellerReturnDecision);
router.post('/seller/returns/:id/receive', verifyAccessToken, requireRole('seller', 'admin'), orderActionLimiter, sellerReceiveAndRefund);
router.get('/admin/disputes', verifyAccessToken, requireRole('admin'), listAdminDisputes);
router.post('/admin/disputes/:id/resolve', verifyAccessToken, requireRole('admin'), orderActionLimiter, resolveDispute);

router.get('/:orderId', verifyAccessToken, getOrder);
router.post('/:orderId/pay', verifyAccessToken, orderActionLimiter, payOrder);
router.post('/:orderId/cancel', verifyAccessToken, orderActionLimiter, cancelOrderHandler);
router.post('/:orderId/demo/expire', verifyAccessToken, orderActionLimiter, demoExpire);

export default router;
