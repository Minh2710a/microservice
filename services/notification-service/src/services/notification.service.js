import { query } from '../config/db.js';
import { pushToUser } from './sse.hub.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Persist a notification (deduplicated by `(user_id, dedupe_key)`) and immediately push it
 * over SSE to every open browser tab of `userId`.
 */
export const createNotification = async ({ userId, type, title, body, link = null, dedupeKey = null }) => {
  if (!UUID_REGEX.test(userId || '') || !title || !body) return null;

  const inserted = await query(
    `INSERT INTO notifications (user_id, type, title, body, link, dedupe_key)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING
     RETURNING id, user_id, type, title, body, link, is_read, created_at`,
    [userId, type, String(title).slice(0, 200), String(body).slice(0, 2000), link, dedupeKey ? String(dedupeKey).slice(0, 160) : null]
  );

  if (inserted.rowCount === 0) return null;
  const notif = inserted.rows[0];
  pushToUser(userId, 'notification', notif);
  return notif;
};

/**
 * Pure mapper turning a domain event `(routingKey, payload)` into zero or more notification specs.
 * Exported separately so it can be unit-tested without a database.
 */
export const mapDomainEventToNotifications = (routingKey, payload = {}) => {
  const out = [];

  switch (routingKey) {
    case 'order.paid': {
      if (payload.userId) {
        out.push({
          userId: payload.userId,
          type: 'ORDER_PAID',
          title: `Order ${payload.orderCode || ''} confirmed`,
          body: 'Payment received. The seller is preparing your package.',
          link: payload.orderId ? `/orders/${payload.orderId}` : '/orders',
          dedupeKey: payload.orderId ? `order.paid:${payload.orderId}:buyer` : null,
        });
      }
      for (const sellerId of payload.sellerIds || []) {
        out.push({
          userId: sellerId,
          type: 'ORDER_PAID',
          title: `New paid order ${payload.orderCode || ''}`,
          body: 'You have a new confirmed package ready to pack in Seller Central.',
          link: '/seller',
          dedupeKey: payload.orderId ? `order.paid:${payload.orderId}:seller:${sellerId}` : null,
        });
      }
      break;
    }

    case 'order.sub_order.status_changed': {
      if (payload.userId && payload.toStatus) {
        const extra = payload.trackingNumber ? ` (${payload.carrier || 'Carrier'}: ${payload.trackingNumber})` : '';
        out.push({
          userId: payload.userId,
          type: 'ORDER_STATUS',
          title: `Package ${payload.subOrderCode || ''} is now ${payload.toStatus}`,
          body:
            payload.toStatus === 'DELIVERED'
              ? 'Your package has been delivered. You can now leave a Verified Purchase review!'
              : payload.toStatus === 'CANCELLED'
                ? `Your package was cancelled by the seller and a refund has been initiated.`
                : `Your package status moved to ${payload.toStatus}${extra}.`,
          link: payload.orderId ? `/orders/${payload.orderId}` : '/orders',
          dedupeKey: payload.subOrderId ? `sub.status:${payload.subOrderId}:${payload.toStatus}` : null,
        });
      }
      break;
    }

    case 'return.requested': {
      if (payload.sellerId) {
        out.push({
          userId: payload.sellerId,
          type: 'RETURN_UPDATE',
          title: `New return request ${payload.rmaCode || ''}`,
          body: 'A customer requested a return. Review it in Seller Central.',
          link: '/seller',
          dedupeKey: payload.returnId ? `return.req:${payload.returnId}` : null,
        });
      }
      break;
    }

    case 'return.approved':
    case 'return.rejected': {
      const approved = routingKey === 'return.approved';
      if (payload.userId) {
        out.push({
          userId: payload.userId,
          type: 'RETURN_UPDATE',
          title: `Return ${payload.rmaCode || ''} ${approved ? 'approved' : 'rejected'}`,
          body: approved
            ? 'The seller approved your return. Add your return tracking number on the order page.'
            : 'The seller rejected your return. You can open an A-to-Z Guarantee claim on the order page.',
          link: payload.orderId ? `/orders/${payload.orderId}` : '/orders',
          dedupeKey: payload.returnId ? `${routingKey}:${payload.returnId}` : null,
        });
      }
      break;
    }

    case 'return.shipped_back': {
      if (payload.sellerId) {
        out.push({
          userId: payload.sellerId,
          type: 'RETURN_UPDATE',
          title: 'Returned package shipped back',
          body: 'The customer has shipped the returned package. Confirm arrival in Seller Central.',
          link: '/seller',
          dedupeKey: payload.returnId ? `return.ship:${payload.returnId}` : null,
        });
      }
      break;
    }

    case 'return.refunded': {
      if (payload.userId) {
        out.push({
          userId: payload.userId,
          type: 'RETURN_UPDATE',
          title: `Refund issued for ${payload.rmaCode || ''}`,
          body: 'Your return has been received and refunded.',
          link: payload.orderId ? `/orders/${payload.orderId}` : '/orders',
          dedupeKey: payload.returnId ? `return.refund:${payload.returnId}` : null,
        });
      }
      break;
    }

    case 'return.disputed': {
      if (payload.sellerId) {
        out.push({
          userId: payload.sellerId,
          type: 'A_TO_Z',
          title: 'A-to-Z Guarantee claim opened',
          body: 'A customer escalated a rejected return to Amazon Admin for review.',
          link: '/seller',
          dedupeKey: payload.returnId ? `return.dispute:${payload.returnId}` : null,
        });
      }
      break;
    }

    case 'return.dispute_resolved': {
      const refunded = payload.status === 'REFUNDED';
      if (payload.userId) {
        out.push({
          userId: payload.userId,
          type: 'A_TO_Z',
          title: `A-to-Z claim ${payload.rmaCode || ''} resolved`,
          body: refunded ? 'Admin ruled in your favor and issued a refund.' : 'Admin closed the A-to-Z claim.',
          link: payload.orderId ? `/orders/${payload.orderId}` : '/orders',
          dedupeKey: payload.returnId ? `return.resolved:${payload.returnId}:buyer` : null,
        });
      }
      if (payload.sellerId) {
        out.push({
          userId: payload.sellerId,
          type: 'A_TO_Z',
          title: `A-to-Z claim ${payload.rmaCode || ''} resolved`,
          body: refunded ? 'Admin ruled to refund the customer.' : 'Admin ruled in your favor and closed the claim.',
          link: '/seller',
          dedupeKey: payload.returnId ? `return.resolved:${payload.returnId}:seller` : null,
        });
      }
      break;
    }

    case 'inventory.low_stock': {
      if (payload.sellerId) {
        out.push({
          userId: payload.sellerId,
          type: 'LOW_STOCK',
          title: `Low stock: ${payload.productTitle || payload.skuId}`,
          body: `Only ${payload.availableStock} unit(s) remaining${payload.variantLabel ? ` (${payload.variantLabel})` : ''}. Restock in Seller Central.`,
          link: '/seller',
          dedupeKey: payload.skuId ? `low_stock:${payload.skuId}:${new Date().toISOString().slice(0, 13)}` : null,
        });
      }
      break;
    }

    case 'review.replied': {
      if (payload.userId) {
        out.push({
          userId: payload.userId,
          type: 'REVIEW_REPLY',
          title: `${payload.sellerName || 'Seller'} replied to your review`,
          body: String(payload.content || '').slice(0, 140),
          link: payload.spuId ? `/products/${payload.spuId}#reviews` : '/',
          dedupeKey: payload.reviewId ? `review.reply:${payload.reviewId}:${payload.repliedAt || ''}` : null,
        });
      }
      break;
    }

    case 'qa.answered': {
      if (payload.userId) {
        out.push({
          userId: payload.userId,
          type: 'QA_ANSWER',
          title: `${payload.answererName || 'Someone'} answered your question`,
          body: String(payload.content || '').slice(0, 140),
          link: payload.spuId ? `/products/${payload.spuId}#questions` : '/',
          dedupeKey: payload.answerId ? `qa.answer:${payload.answerId}` : null,
        });
      }
      break;
    }

    default:
      break;
  }

  return out;
};

/** Handle any incoming domain event (from RabbitMQ OR HTTP /internal/events). */
export const handleDomainEvent = async (routingKey, payload = {}) => {
  // Back-in-stock fan-out to every waiting watcher of this SKU
  if (routingKey === 'inventory.back_in_stock' && payload.skuId) {
    const watchers = await query(
      `UPDATE stock_watches
       SET status = 'NOTIFIED', notified_at = NOW()
       WHERE sku_id = $1 AND status = 'WAITING'
       RETURNING id, user_id, spu_id, product_title, variant_label`,
      [payload.skuId]
    );

    let sent = 0;
    for (const w of watchers.rows) {
      const created = await createNotification({
        userId: w.user_id,
        type: 'BACK_IN_STOCK',
        title: `Back in stock: ${payload.productTitle || w.product_title}`,
        body: `${payload.variantLabel || w.variant_label || 'This item'} is available again (${payload.availableStock || 1} in stock). Grab it before it sells out!`,
        link: `/products/${payload.spuId || w.spu_id}`,
        dedupeKey: `back_in_stock:${w.id}:${new Date().toISOString().slice(0, 16)}`,
      });
      if (created) sent += 1;
    }
    return sent;
  }

  const specs = mapDomainEventToNotifications(routingKey, payload);
  let sent = 0;
  for (const spec of specs) {
    if (await createNotification(spec)) sent += 1;
  }
  return sent;
};

/* ------------------------------------------------------------------ */
/* Inbox & Watchlist queries                                           */
/* ------------------------------------------------------------------ */

export const listNotifications = async (userId, limit = 25) => {
  const [rows, unread] = await Promise.all([
    query(
      `SELECT id, type, title, body, link, is_read, created_at
       FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2`,
      [userId, limit]
    ),
    query('SELECT COUNT(*)::int AS cnt FROM notifications WHERE user_id = $1 AND is_read = FALSE', [userId]),
  ]);
  return { notifications: rows.rows, unread_count: unread.rows[0].cnt };
};

export const markRead = async (userId, id) => {
  const res = await query(
    'UPDATE notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2 RETURNING id',
    [id, userId]
  );
  return res.rowCount > 0;
};

export const markAllRead = async (userId) => {
  const res = await query('UPDATE notifications SET is_read = TRUE WHERE user_id = $1 AND is_read = FALSE', [userId]);
  return res.rowCount;
};

export const listWatches = async (userId) => {
  const res = await query(
    `SELECT id, sku_id, spu_id, product_title, variant_label, status, notified_at, created_at
     FROM stock_watches WHERE user_id = $1 ORDER BY created_at DESC`,
    [userId]
  );
  return res.rows;
};

export const watchSku = async ({ userId, skuId, spuId, productTitle, variantLabel }) => {
  const res = await query(
    `INSERT INTO stock_watches (user_id, sku_id, spu_id, product_title, variant_label, status, notified_at)
     VALUES ($1, $2, $3, $4, $5, 'WAITING', NULL)
     ON CONFLICT (user_id, sku_id) DO UPDATE
       SET status = 'WAITING', notified_at = NULL, product_title = EXCLUDED.product_title, variant_label = EXCLUDED.variant_label
     RETURNING id, sku_id, spu_id, product_title, variant_label, status, created_at`,
    [userId, skuId, spuId, productTitle, variantLabel || null]
  );
  return res.rows[0];
};

export const unwatchSku = async (userId, skuId) => {
  const res = await query('DELETE FROM stock_watches WHERE user_id = $1 AND sku_id = $2', [userId, skuId]);
  return res.rowCount > 0;
};
