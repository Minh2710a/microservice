import { startRabbit } from '../config/rabbitmq.js';
import { recordVerifiedPurchase } from '../services/verifiedPurchase.service.js';

/**
 * Consumes `order.delivered` from `x.domain.events` and syncs delivered items into MongoDB
 * `verified_purchases`, so Verified Purchase checks work in <1ms without calling order-service.
 */
export const startReviewMessaging = () =>
  startRabbit(async (channel) => {
    await channel.assertExchange('x.domain.events', 'topic', { durable: true });
    await channel.assertQueue('q.review.order.delivered', { durable: true });
    await channel.bindQueue('q.review.order.delivered', 'x.domain.events', 'order.delivered');

    await channel.consume('q.review.order.delivered', async (message) => {
      if (!message) return;
      try {
        const event = JSON.parse(message.content.toString());
        const items = Array.isArray(event.items) ? event.items : [];

        for (const item of items) {
          await recordVerifiedPurchase({
            userId: event.userId,
            spuId: item.spu_id,
            skuId: item.sku_id,
            variantLabel: item.variant_label || '',
            sellerId: event.sellerId || '',
            subOrderId: event.subOrderId || '',
            deliveredAt: event.deliveredAt,
          });
        }

        if (items.length > 0) {
          console.log(`[RabbitMQ] Synced ${items.length} verified_purchases record(s) for sub-order ${event.subOrderId}.`);
        }
        channel.ack(message);
      } catch (error) {
        console.error('[RabbitMQ] Could not process order.delivered event:', error.message);
        // Requeue once if MongoDB isn't ready yet; drop malformed messages so the queue doesn't stall
        const requeue = !message.fields.redelivered && error.name === 'MongoUnavailableError';
        channel.nack(message, false, requeue);
      }
    });
  });
