import Redis from 'ioredis';
import dotenv from 'dotenv';

dotenv.config();

const redisUrl = process.env.UPSTASH_REDIS_URL || 'redis://127.0.0.1:6379';

export const redis = new Redis(redisUrl, {
  maxRetriesPerRequest: 3,
  retryStrategy(times) {
    if (times > 5) {
      console.warn('[Redis] Retry limit reached. Pausing reconnections until next command.');
      return null; // Stop retrying after 5 attempts to prevent log floods
    }
    const delay = Math.min(times * 500, 3000);
    return delay;
  },
  lazyConnect: true, // Connect on startup check or first command
  tls: redisUrl.startsWith('rediss://') ? { rejectUnauthorized: false } : undefined,
});

redis.on('connect', () => {
  console.log('[Upstash Redis] Connected successfully to Redis.');
});

redis.on('error', (err) => {
  console.warn(`[Upstash Redis Warning]: ${err.message}`);
});

export const testRedisConnection = async () => {
  try {
    if (redis.status === 'wait') {
      await redis.connect();
    }
    const pong = await redis.ping();
    console.log(`[Upstash Redis] Ping response: ${pong}`);
    return true;
  } catch (error) {
    console.warn(`[Upstash Redis] Connection check failed: ${error.message}`);
    console.warn('[Upstash Redis] Please verify UPSTASH_REDIS_URL in services/auth-service/.env');
    return false;
  }
};

/**
 * Key format: auth:rt:<userId>
 * TTL defaults to 7 days (604800 seconds)
 */
export const RT_PREFIX = 'auth:rt:';
export const RT_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

export const setRefreshToken = async (userId, token, ttl = RT_TTL_SECONDS) => {
  const key = `${RT_PREFIX}${userId}`;
  return await redis.set(key, token, 'EX', ttl);
};

export const getRefreshToken = async (userId) => {
  const key = `${RT_PREFIX}${userId}`;
  return await redis.get(key);
};

export const deleteRefreshToken = async (userId) => {
  const key = `${RT_PREFIX}${userId}`;
  return await redis.del(key);
};

export default {
  redis,
  testRedisConnection,
  setRefreshToken,
  getRefreshToken,
  deleteRefreshToken,
  RT_PREFIX,
  RT_TTL_SECONDS,
};
