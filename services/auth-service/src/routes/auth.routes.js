import { Router } from 'express';
import {
  signup,
  signin,
  signout,
  refresh,
  getCurrentUser,
} from '../controllers/auth.controller.js';
import {
  getSessions,
  deleteSession,
  logoutOtherSessions,
} from '../controllers/session.controller.js';
import {
  listAddresses,
  createAddress,
  updateAddress,
  setDefaultAddress,
  deleteAddress,
} from '../controllers/address.controller.js';
import {
  applyForSeller,
  getMyApplication,
  listApplications,
  approveApplication,
  rejectApplication,
} from '../controllers/seller.controller.js';
import { verifyAccessToken } from '../middleware/auth.middleware.js';
import { requireRole, requireActiveSession, ROLES } from '../middleware/rbac.middleware.js';
import { rateLimit, emailKey, userIdKey } from '../middleware/rateLimit.middleware.js';

const router = Router();

// Rate limiters (sliding window, Upstash Redis)
const signinIpLimiter = rateLimit({
  name: 'signin:ip',
  windowSeconds: 60,
  max: 5,
  message: 'Too many sign-in attempts. Please wait a minute and try again.',
});
const signinAccountLimiter = rateLimit({
  name: 'signin:account',
  windowSeconds: 60,
  max: 5,
  keyGenerator: emailKey,
  message: 'Too many sign-in attempts for this account. Please wait a minute and try again.',
});
const signupLimiter = rateLimit({
  name: 'signup:ip',
  windowSeconds: 60,
  max: 5,
  message: 'Too many sign-up attempts. Please wait a minute and try again.',
});
const refreshLimiter = rateLimit({ name: 'refresh:ip', windowSeconds: 60, max: 30 });
const userWriteLimiter = rateLimit({
  name: 'user-write',
  windowSeconds: 60,
  max: 30,
  keyGenerator: userIdKey,
});
const sellerApplyLimiter = rateLimit({
  name: 'seller-apply',
  windowSeconds: 60,
  max: 5,
  keyGenerator: userIdKey,
});

// Public routes
router.post('/signup', signupLimiter, signup);
router.post('/signin', signinIpLimiter, signinAccountLimiter, signin);
router.post('/signout', signout);
router.post('/refresh', refreshLimiter, refresh);

// Protected routes
router.get('/me', verifyAccessToken, getCurrentUser);

// Multi-device session management
router.get('/sessions', verifyAccessToken, requireActiveSession, getSessions);
router.post('/sessions/logout-others', verifyAccessToken, requireActiveSession, logoutOtherSessions);
router.delete('/sessions/:sid', verifyAccessToken, requireActiveSession, deleteSession);

// Address book
router.get('/addresses', verifyAccessToken, listAddresses);
router.post('/addresses', verifyAccessToken, userWriteLimiter, createAddress);
router.put('/addresses/:id', verifyAccessToken, userWriteLimiter, updateAddress);
router.post('/addresses/:id/default', verifyAccessToken, userWriteLimiter, setDefaultAddress);
router.delete('/addresses/:id', verifyAccessToken, userWriteLimiter, deleteAddress);

// Customer -> Seller upgrade
router.post('/seller/apply', verifyAccessToken, sellerApplyLimiter, applyForSeller);
router.get('/seller/application', verifyAccessToken, getMyApplication);

// Admin: review seller applications (role re-checked against the database)
const adminOnly = [verifyAccessToken, requireRole(ROLES.ADMIN, { fresh: true })];
router.get('/admin/seller-applications', ...adminOnly, listApplications);
router.post('/admin/seller-applications/:id/approve', ...adminOnly, userWriteLimiter, approveApplication);
router.post('/admin/seller-applications/:id/reject', ...adminOnly, userWriteLimiter, rejectApplication);

export default router;
