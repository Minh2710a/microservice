import { startRabbit } from '../config/rabbitmq.js';
import { expireOrder } from '../services/order.saga.js';

/**
 * Domain events (only when RabbitMQ is configured).
 *  inventory.reservation.expired  -> expire the matching order right away
 *                                    (the sweeper would do it within a few seconds anyway)
 *  order.paid                     -> published by order-service for future consumers
 */
export const startOrderMessaging = () =>
  startRabbit(async (channel) => {
    await channel.assertExchange('x.domain.events', 'topic', { durable: true });

    await channel.assertQueue('q.order.reservation.expired', { durable: true });
    await channel.bindQueue('q.order.reservation.expired', 'x.domain.events', 'inventory.reservation.expired');

    await channel.consume('q.order.reservation.expired', async (message) => {
      if (!message) return;
      try {
        const { orderId } = JSON.parse(message.content.toString());
        if (orderId && (await expireOrder(orderId, { requireDue: false }))) {
          console.log(`[RabbitMQ] Order ${orderId} expired by inventory.reservation.expired event.`);
        }
        channel.ack(message);
      } catch (error) {
        console.error('[RabbitMQ] Could not process expiry event:', error.message);
        // Drop it: the order sweeper still expires the order
        channel.nack(message, false, false);
      }
    });
  });
