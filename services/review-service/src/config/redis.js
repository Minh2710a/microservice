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
    console.warn('[Upstash Redis] Please verify UPSTASH_REDIS_URL in services/review-service/.env');
    return false;
  }
};

/**
 * Keys
 *   review:helpful:<reviewId>     SET          user ids that found the review helpful (no double votes)
 *   review:views:hll:<spuId>      HyperLogLog  unique readers of a product's reviews (~12KB max)
 *   review:stats:<spuId>          STRING JSON  cached rating stats (10 min, deleted on every change)
 */
export const helpfulKey = (reviewId) => `review:helpful:${reviewId}`;
export const questionUpvoteKey = (questionId) => `qa:upvote:${questionId}`;
export const viewsKey = (spuId) => `review:views:hll:${spuId}`;
export const statsKey = (spuId) => `review:stats:${spuId}`;

/**
 * "Helpful" vote toggle in ONE atomic step: a user can never be counted twice, even with
 * parallel clicks. KEYS[1] = review:helpful:<id>, ARGV[1] = userId.
 * Returns { voted(0|1), totalVotes }.
 */
redis.defineCommand('toggleHelpful', {
  numberOfKeys: 1,
  lua: `
    if redis.call('SISMEMBER', KEYS[1], ARGV[1]) == 1 then
      redis.call('SREM', KEYS[1], ARGV[1])
      return { 0, redis.call('SCARD', KEYS[1]) }
    end
    redis.call('SADD', KEYS[1], ARGV[1])
    return { 1, redis.call('SCARD', KEYS[1]) }
  `,
});

/**
 * Sliding-window-log rate limiter (sorted set, score = request timestamp in ms).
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
