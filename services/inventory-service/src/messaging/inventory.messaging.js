import { startRabbit } from '../config/rabbitmq.js';
import { expireReservationById } from '../services/inventory.service.js';

/**
 * RabbitMQ topology for the exact "15 minute hold" (TTL + Dead-Letter Exchange):
 *
 *  inventory-service --publish(expiration=ttl)--> x.inventory.wait
 *       --> q.inventory.reservation.wait   (no consumer, messages just age)
 *       --(message TTL expires => dead-lettered)--> x.inventory.dlx
 *       --> q.inventory.reservation.release  --> consumer below releases the stock
 *
 * Also declares the shared topic exchange used for domain events.
 */
export const startInventoryMessaging = () =>
  startRabbit(async (channel) => {
    await channel.assertExchange('x.inventory.wait', 'direct', { durable: true });
    await channel.assertExchange('x.inventory.dlx', 'direct', { durable: true });
    await channel.assertExchange('x.domain.events', 'topic', { durable: true });

    await channel.assertQueue('q.inventory.reservation.wait', {
      durable: true,
      arguments: {
        'x-dead-letter-exchange': 'x.inventory.dlx',
        'x-dead-letter-routing-key': 'reservation.release',
      },
    });
    await channel.bindQueue('q.inventory.reservation.wait', 'x.inventory.wait', 'reservation.wait');

    await channel.assertQueue('q.inventory.reservation.release', { durable: true });
    await channel.bindQueue('q.inventory.reservation.release', 'x.inventory.dlx', 'reservation.release');

    await channel.consume('q.inventory.reservation.release', async (message) => {
      if (!message) return;
      try {
        const { reservationId } = JSON.parse(message.content.toString());
        const result = await expireReservationById(reservationId);
        if (result.success && result.changed) {
          console.log(`[RabbitMQ] DLX expired reservation ${reservationId} -> stock returned.`);
        }
        channel.ack(message);
      } catch (error) {
        console.error('[RabbitMQ] Could not process expiry message:', error.message);
        // Drop it: the Redis/DB sweepers will still release the reservation
        channel.nack(message, false, false);
      }
    });
  });
