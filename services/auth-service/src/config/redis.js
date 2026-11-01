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
 * Multi-device session storage (replaces the old single `auth:rt:<userId>` key).
 *
 *   auth:sessions:<userId>        SET   of session ids (one per logged-in device)
 *   auth:session:<userId>:<sid>   HASH  { jti, prev_jti, rotated_at, ip, user_agent,
 *                                         created_at, last_active }  (TTL = 7 days)
 *
 * `jti` is the id of the ONLY refresh token that is currently valid for that device.
 */
export const SESSIONS_SET_PREFIX = 'auth:sessions:';
export const SESSION_PREFIX = 'auth:session:';
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

export const sessionsSetKey = (userId) => `${SESSIONS_SET_PREFIX}${userId}`;
export const sessionKey = (userId, sid) => `${SESSION_PREFIX}${userId}:${sid}`;

/**
 * Atomic refresh-token rotation (Lua so that check + swap cannot interleave).
 *
 * KEYS[1] = session hash key
 * ARGV    = presentedJti, newJti, nowMs, graceMs, ttlSeconds, ip, userAgent
 *
 * Returns:
 *   'OK'         presented token was the current one -> rotated to newJti
 *   'NO_SESSION' session does not exist (signed out / expired / revoked)
 *   'RACE'       presented token is the one rotated away <= graceMs ago (parallel tabs)
 *   'REUSE'      presented token is an old, already-rotated token -> token theft signal
 */
redis.defineCommand('rotateSession', {
  numberOfKeys: 1,
  lua: `
    if redis.call('EXISTS', KEYS[1]) == 0 then
      return 'NO_SESSION'
    end

    local current = redis.call('HGET', KEYS[1], 'jti')
    if current == ARGV[1] then
      redis.call('HSET', KEYS[1],
        'prev_jti', current,
        'jti', ARGV[2],
        'rotated_at', ARGV[3],
        'last_active', ARGV[3],
        'ip', ARGV[6],
        'user_agent', ARGV[7])
      redis.call('EXPIRE', KEYS[1], tonumber(ARGV[5]))
      return 'OK'
    end

    local previous = redis.call('HGET', KEYS[1], 'prev_jti')
    local rotatedAt = tonumber(redis.call('HGET', KEYS[1], 'rotated_at') or '0') or 0
    if previous == ARGV[1] and (tonumber(ARGV[3]) - rotatedAt) <= tonumber(ARGV[4]) then
      return 'RACE'
    end

    return 'REUSE'
  `,
});

/**
 * Update last_active only if the session still exists
 * (a plain HSET on a deleted key would resurrect it without a TTL).
 *
 * KEYS[1] = session hash key, ARGV[1] = nowMs
 */
redis.defineCommand('touchSession', {
  numberOfKeys: 1,
  lua: `
    if redis.call('EXISTS', KEYS[1]) == 1 then
      redis.call('HSET', KEYS[1], 'last_active', ARGV[1])
      return 1
    end
    return 0
  `,
});

/**
 * Sliding-window-log rate limiter (sorted set, score = request timestamp in ms).
 * Rejected requests are NOT recorded, so a blocked client recovers as soon as its
 * oldest request leaves the window.
 *
 * KEYS[1] = limiter key
 * ARGV    = nowMs, windowMs, limit, uniqueMember
 *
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

export default {
  redis,
  testRedisConnection,
  sessionsSetKey,
  sessionKey,
  SESSION_TTL_SECONDS,
};
