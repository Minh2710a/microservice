import { startRabbit } from '../config/rabbitmq.js';
import { handleDomainEvent } from '../services/notification.service.js';

/** Subscribes to every event on `x.domain.events` when RabbitMQ is enabled. */
export const startNotificationMessaging = () =>
  startRabbit(async (channel) => {
    await channel.assertExchange('x.domain.events', 'topic', { durable: true });
    await channel.assertQueue('q.notification.events', { durable: true });
    await channel.bindQueue('q.notification.events', 'x.domain.events', '#');

    await channel.consume('q.notification.events', async (message) => {
      if (!message) return;
      try {
        const routingKey = message.fields.routingKey;
        const payload = JSON.parse(message.content.toString());
        await handleDomainEvent(routingKey, payload);
        channel.ack(message);
      } catch (error) {
        console.error('[RabbitMQ] Notification consumer error:', error.message);
        channel.nack(message, false, false);
      }
    });
  });
