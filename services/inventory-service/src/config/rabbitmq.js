import amqplib from 'amqplib';
import dotenv from 'dotenv';

dotenv.config();

/**
 * OPTIONAL RabbitMQ / CloudAMQP helper.
 *
 * Without RABBITMQ_URL the service keeps working: every publish becomes a no-op and the
 * Redis/DB sweepers do the job (RabbitMQ only makes expiry exact + adds domain events).
 *
 * `startRabbit(setup)` registers a setup callback that (re)declares exchanges / queues /
 * consumers every time a connection is (re)established.
 */
const url = process.env.RABBITMQ_URL || process.env.CLOUDAMQP_URL || '';
const RECONNECT_MS = 10000;

let channel = null;
let reconnectTimer = null;
const setups = [];

export const rabbitEnabled = () => Boolean(url);

const scheduleReconnect = () => {
  if (reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connect();
  }, RECONNECT_MS);
};

const connect = async () => {
  try {
    const connection = await amqplib.connect(url);
    connection.on('error', (err) => console.warn('[RabbitMQ] Connection error:', err.message));
    connection.on('close', () => {
      console.warn('[RabbitMQ] Connection closed. Reconnecting...');
      channel = null;
      scheduleReconnect();
    });

    const ch = await connection.createChannel();
    ch.on('error', (err) => console.warn('[RabbitMQ] Channel error:', err.message));

    for (const setup of setups) {
      await setup(ch);
    }

    channel = ch;
    console.log('[RabbitMQ] Connected and topology ready.');
  } catch (error) {
    console.warn('[RabbitMQ] Connection failed:', error.message);
    channel = null;
    scheduleReconnect();
  }
};

export const startRabbit = async (setup) => {
  setups.push(setup);
  if (!url) {
    if (setups.length === 1) {
      console.log('[RabbitMQ] RABBITMQ_URL not set -> running without RabbitMQ (sweepers only).');
    }
    return;
  }
  if (setups.length === 1) {
    await connect();
  } else if (channel) {
    await setup(channel);
  }
};

const NOTIF_URL = (process.env.NOTIFICATION_SERVICE_URL || 'http://localhost:4007').replace(/\/+$/, '');
const INTERNAL_KEY = process.env.INTERNAL_API_KEY || '';

const forwardToNotificationHttp = (routingKey, payload) => {
  if (!NOTIF_URL) return;
  fetch(`${NOTIF_URL}/internal/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(INTERNAL_KEY ? { 'x-internal-key': INTERNAL_KEY } : {}) },
    body: JSON.stringify({ routingKey, payload }),
    signal: AbortSignal.timeout(2000),
  }).catch(() => {});
};

/** Fire-and-forget publish. Falls back to notification-service HTTP when RabbitMQ is off. */
export const publish = (exchange, routingKey, payload, options = {}) => {
  if (!channel) {
    if (exchange === 'x.domain.events') forwardToNotificationHttp(routingKey, payload);
    return false;
  }
  try {
    return channel.publish(exchange, routingKey, Buffer.from(JSON.stringify(payload)), {
      contentType: 'application/json',
      persistent: true,
      ...options,
    });
  } catch (error) {
    console.warn('[RabbitMQ] Publish failed:', error.message);
    return false;
  }
};
