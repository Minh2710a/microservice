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
    console.warn('[Upstash Redis] Please verify UPSTASH_REDIS_URL in services/inventory-service/.env');
    return false;
  }
};

/**
 * Keys
 *   inv:stock:<skuId>              STRING int   available stock mirror (Tier-1 gate, in RAM)
 *   inv:res:lock:<reservationId>   STRING       "this reservation already took stock from Redis"
 *                                               (guard that makes release idempotent)
 *   inv:reservation:expiries       ZSET         score = expiresAtMs, member = reservationId
 */
export const STOCK_PREFIX = 'inv:stock:';
export const LOCK_PREFIX = 'inv:res:lock:';
export const EXPIRIES_KEY = 'inv:reservation:expiries';

// The lock only guards against double release; it lives as long as the reservation does.
// A long TTL (instead of the 15 min reservation window) keeps release idempotent even if the
// expiry worker is late.
export const LOCK_TTL_SECONDS = 24 * 60 * 60;

export const stockKey = (skuId) => `${STOCK_PREFIX}${skuId}`;
export const lockKey = (reservationId) => `${LOCK_PREFIX}${reservationId}`;
export const skuIdFromStockKey = (key) => key.slice(STOCK_PREFIX.length);

/**
 * TIER 1 - atomic, all-or-nothing multi-SKU reserve (runs in < 1ms inside Redis).
 * If ONE sku is short, NOTHING is decremented.
 *
 * Variable number of keys => call as redis.multiReserve(numKeys, ...KEYS, ...ARGV)
 *   KEYS[1]      = inv:res:lock:<reservationId>
 *   KEYS[2..N+1] = inv:stock:<skuId>
 *   ARGV[1]      = lock TTL seconds
 *   ARGV[2..N+1] = quantity for KEYS[2..N+1]
 *
 * Returns:
 *   { 1, 'OK' }                          stock taken
 *   { 1, 'ALREADY_RESERVED' }            same reservation id replayed
 *   { 0, <stockKey>, <currentStock> }    not enough stock
 *   { -1, <stockKey> }                   stock key missing (not warmed up)
 */
redis.defineCommand('multiReserve', {
  lua: `
    if redis.call('EXISTS', KEYS[1]) == 1 then
      return { 1, 'ALREADY_RESERVED' }
    end

    for i = 2, #KEYS do
      local raw = redis.call('GET', KEYS[i])
      if not raw then
        return { -1, KEYS[i] }
      end
      local current = tonumber(raw)
      local needed = tonumber(ARGV[i])
      if current < needed then
        return { 0, KEYS[i], current }
      end
    end

    for i = 2, #KEYS do
      redis.call('DECRBY', KEYS[i], tonumber(ARGV[i]))
    end

    redis.call('SET', KEYS[1], 'RESERVED', 'EX', tonumber(ARGV[1]))
    return { 1, 'OK' }
  `,
});

/**
 * Give stock back to Redis - at most ONCE per reservation (guarded by the lock key).
 *
 *   KEYS[1]      = inv:res:lock:<reservationId>
 *   KEYS[2..N+1] = inv:stock:<skuId>
 *   ARGV[2..N+1] = quantity for KEYS[2..N+1]   (ARGV[1] unused to keep indexes aligned)
 *
 * Returns 1 when stock was returned, 0 when the lock was already gone (nothing to do).
 */
redis.defineCommand('multiRelease', {
  lua: `
    if redis.call('EXISTS', KEYS[1]) == 0 then
      return 0
    end

    redis.call('DEL', KEYS[1])
    for i = 2, #KEYS do
      if redis.call('EXISTS', KEYS[i]) == 1 then
        redis.call('INCRBY', KEYS[i], tonumber(ARGV[i]))
      end
    end
    return 1
  `,
});

/**
 * Restock: add units to the Redis mirror. If the key exists it is INCREMENTED (safe against
 * concurrent reservations); if it was evicted it is re-seeded from the new NeonDB value.
 *
 *   KEYS[1] = inv:stock:<skuId>;  ARGV[1] = units added;  ARGV[2] = available stock in NeonDB after the restock
 */
redis.defineCommand('restockStock', {
  numberOfKeys: 1,
  lua: `
    if redis.call('EXISTS', KEYS[1]) == 1 then
      return redis.call('INCRBY', KEYS[1], tonumber(ARGV[1]))
    end
    redis.call('SET', KEYS[1], tonumber(ARGV[2]))
    return tonumber(ARGV[2])
  `,
});

export default { redis, testRedisConnection };
