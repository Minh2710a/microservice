import { Router } from 'express';
import {
  streamNotifications,
  getNotifications,
  readNotification,
  readAllNotifications,
  getWatches,
  createWatch,
  removeWatch,
} from '../controllers/notification.controller.js';
import { verifyAccessToken } from '../middleware/auth.middleware.js';

const router = Router();

router.get('/stream', verifyAccessToken, streamNotifications);
router.get('/', verifyAccessToken, getNotifications);
router.post('/read-all', verifyAccessToken, readAllNotifications);
router.patch('/:id/read', verifyAccessToken, readNotification);

router.get('/watches', verifyAccessToken, getWatches);
router.post('/watches', verifyAccessToken, createWatch);
router.delete('/watches/:skuId', verifyAccessToken, removeWatch);

export default router;
