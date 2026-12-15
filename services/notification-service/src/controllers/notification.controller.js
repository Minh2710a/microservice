import { addSseClient } from '../services/sse.hub.js';
import {
  listNotifications,
  markRead,
  markAllRead,
  listWatches,
  watchSku,
  unwatchSku,
  handleDomainEvent,
} from '../services/notification.service.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const INTERNAL_API_KEY = process.env.INTERNAL_API_KEY || '';
const text = (v) => (typeof v === 'string' ? v.trim() : '');

const serverError = (res, error, label) => {
  console.error(`[${label}]:`, error);
  return res.status(500).json({ success: false, message: 'Server error while handling notifications.' });
};

/** GET /api/notifications/stream?token=<jwt> */
export const streamNotifications = (req, res) => {
  addSseClient(req.user.userId, req, res);
};

/** GET /api/notifications?limit=25 */
export const getNotifications = async (req, res) => {
  try {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 25, 1), 100);
    const data = await listNotifications(req.user.userId, limit);
    return res.status(200).json({ success: true, ...data });
  } catch (error) {
    return serverError(res, error, 'GetNotifications Controller Error');
  }
};

/** PATCH /api/notifications/:id/read */
export const readNotification = async (req, res) => {
  if (!UUID_REGEX.test(req.params.id)) return res.status(404).json({ success: false, message: 'Notification not found.' });
  try {
    const ok = await markRead(req.user.userId, req.params.id);
    if (!ok) return res.status(404).json({ success: false, message: 'Notification not found.' });
    return res.status(200).json({ success: true });
  } catch (error) {
    return serverError(res, error, 'ReadNotification Controller Error');
  }
};

/** POST /api/notifications/read-all */
export const readAllNotifications = async (req, res) => {
  try {
    const updated = await markAllRead(req.user.userId);
    return res.status(200).json({ success: true, updated });
  } catch (error) {
    return serverError(res, error, 'ReadAllNotifications Controller Error');
  }
};

/** GET /api/notifications/watches */
export const getWatches = async (req, res) => {
  try {
    return res.status(200).json({ success: true, watches: await listWatches(req.user.userId) });
  } catch (error) {
    return serverError(res, error, 'GetWatches Controller Error');
  }
};

/** POST /api/notifications/watches   { sku_id, spu_id, product_title, variant_label? } */
export const createWatch = async (req, res) => {
  const skuId = text(req.body?.sku_id);
  const spuId = text(req.body?.spu_id);
  const productTitle = text(req.body?.product_title);
  const variantLabel = text(req.body?.variant_label);

  if (!skuId || !spuId || !productTitle) {
    return res.status(400).json({ success: false, message: 'sku_id, spu_id and product_title are required.' });
  }
  try {
    const watch = await watchSku({ userId: req.user.userId, skuId, spuId, productTitle, variantLabel });
    return res.status(201).json({ success: true, watch });
  } catch (error) {
    return serverError(res, error, 'CreateWatch Controller Error');
  }
};

/** DELETE /api/notifications/watches/:skuId */
export const removeWatch = async (req, res) => {
  try {
    await unwatchSku(req.user.userId, req.params.skuId);
    return res.status(200).json({ success: true });
  } catch (error) {
    return serverError(res, error, 'RemoveWatch Controller Error');
  }
};

/** POST /internal/events   { routingKey, payload }   (HTTP fallback when RabbitMQ is not configured) */
export const ingestInternalEvent = async (req, res) => {
  if (INTERNAL_API_KEY && req.get('x-internal-key') !== INTERNAL_API_KEY) {
    return res.status(401).json({ success: false, message: 'Invalid internal key.' });
  }
  const routingKey = text(req.body?.routingKey);
  if (!routingKey) return res.status(400).json({ success: false, message: 'routingKey is required.' });

  try {
    const sent = await handleDomainEvent(routingKey, req.body?.payload || {});
    return res.status(200).json({ success: true, sent });
  } catch (error) {
    return serverError(res, error, 'IngestInternalEvent Controller Error');
  }
};
