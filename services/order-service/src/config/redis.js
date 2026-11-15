import Redis from 'ioredis';
import dotenv from 'dotenv';

dotenv.config();

const redisUrl = process.env.UPSTASH_REDIS_URL || 'redis://127.0.0.1:6379';

export const redis = new Redis(redisUrl, {
  maxRetriesPerRequest: 3,
  retryStrategy(times) {
    if (times > 5) {
      console.warn('[Redis] Retry limit reached. Pausing reconnections until next command.');
      return null;
    }
    return Math.min(times * 500, 3000);
  },
  lazyConnect: true,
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
    console.warn('[Upstash Redis] Please verify UPSTASH_REDIS_URL in services/order-service/.env');
    return false;
  }
};

/**
 * Atomically claim an Idempotency-Key (check + set in ONE step, so 3 parallel "Pay" clicks
 * cannot all believe they are first).
 *
 *   KEYS[1] = idem:order:<userId>:<idempotencyKey>   (HASH)
 *   ARGV[1] = sha256 of the request payload
 *   ARGV[2] = TTL (seconds) while IN_PROGRESS
 *
 * Returns:
 *   { 'NEW' }                                  first time: caller owns the key and must process
 *   { 'IN_PROGRESS' }                          somebody else is processing the same request
 *   { 'MISMATCH' }                             same key, different payload
 *   { 'COMPLETED', statusCode, bodyJson }      finished before: replay this response
 */
redis.defineCommand('claimIdempotencyKey', {
  numberOfKeys: 1,
  lua: `
    local status = redis.call('HGET', KEYS[1], 'status')
    if not status then
      redis.call('HSET', KEYS[1], 'status', 'IN_PROGRESS', 'req_hash', ARGV[1])
      redis.call('EXPIRE', KEYS[1], tonumber(ARGV[2]))
      return { 'NEW' }
    end

    local storedHash = redis.call('HGET', KEYS[1], 'req_hash')
    if storedHash ~= ARGV[1] then
      return { 'MISMATCH' }
    end

    if status == 'IN_PROGRESS' then
      return { 'IN_PROGRESS' }
    end

    return { 'COMPLETED', redis.call('HGET', KEYS[1], 'status_code'), redis.call('HGET', KEYS[1], 'body') }
  `,
});

/**
 * Sliding-window-log rate limiter (sorted set, score = request timestamp in ms).
 * Rejected requests are NOT recorded, so a blocked client recovers as soon as its
 * oldest request leaves the window.
 *
 * KEYS[1] = limiter key;  ARGV = nowMs, windowMs, limit, uniqueMember
 * Returns { allowed(0|1), currentCount, retryAfterMs }
 */
redis.defineCommand('slidingWindowLimit', {
  numberOfKeys: 1,
  lua: `
    local now = tonumber(ARGV[1])
    local window = tonumber(ARGV[2])
    local limit = tonumber(ARGV[3])

    redis.call('ZREMRANGEBYSCORE', KEYS[1], 0, now - window)
    local count = redis.call('ZCARD', KEYS[1])

    if count >= limit then
      local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
      local retryAfter = window - (now - tonumber(oldest[2]))
      if retryAfter < 1 then retryAfter = 1 end
      return { 0, count, retryAfter }
    end

    redis.call('ZADD', KEYS[1], now, ARGV[4])
    redis.call('PEXPIRE', KEYS[1], window)
    return { 1, count + 1, 0 }
  `,
});

export default { redis, testRedisConnection };
