import amqplib from 'amqplib';
import dotenv from 'dotenv';

dotenv.config();

/**
 * OPTIONAL RabbitMQ / CloudAMQP helper.
 *
 * Without RABBITMQ_URL, review-service still verifies purchases over gRPC against order-service
 * (and caches hits into `verified_purchases`). With RABBITMQ_URL, `order.delivered` events
 * populate `verified_purchases` immediately so checks stay instant even if order-service restarts.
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
      console.log('[RabbitMQ] RABBITMQ_URL not set -> running without RabbitMQ (gRPC fallback + lazy cache).');
    }
    return;
  }
  if (setups.length === 1) {
    await connect();
  } else if (channel) {
    await setup(channel);
  }
};
