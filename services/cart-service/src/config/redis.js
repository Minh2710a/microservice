import Redis from 'ioredis';
import dotenv from 'dotenv';

dotenv.config();

const redisUrl = process.env.UPSTASH_REDIS_URL || 'redis://127.0.0.1:6379';

export const redis = new Redis(redisUrl, {
  maxRetriesPerRequest: 3,
  retryStrategy(times) {
    if (times > 5) return null;
    return Math.min(times * 500, 3000);
  },
  lazyConnect: true,
  tls: redisUrl.startsWith('rediss://') ? { rejectUnauthorized: false } : undefined,
});

redis.on('connect', () => console.log('[Upstash Redis] Connected successfully to Redis.'));
redis.on('error', (err) => console.warn(`[Upstash Redis Warning]: ${err.message}`));

export const testRedisConnection = async () => {
  try {
    if (redis.status === 'wait') await redis.connect();
    await redis.ping();
    return true;
  } catch (error) {
    console.warn(`[Upstash Redis] Connection check failed: ${error.message}`);
    return false;
  }
};

export default redis;
