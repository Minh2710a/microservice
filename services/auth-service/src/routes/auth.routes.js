import { Router } from 'express';
import {
  signup,
  signin,
  signout,
  refresh,
  getCurrentUser,
} from '../controllers/auth.controller.js';
import { verifyAccessToken } from '../middleware/auth.middleware.js';

const router = Router();

// Public routes
router.post('/signup', signup);
router.post('/signin', signin);
router.post('/signout', signout);
router.post('/refresh', refresh);

// Protected routes
router.get('/me', verifyAccessToken, getCurrentUser);

export default router;
