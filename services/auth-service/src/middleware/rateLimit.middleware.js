import { randomUUID, createHash } from 'crypto';
import { redis } from '../config/redis.js';

/**
 * Sliding-window-log rate limiter backed by Upstash Redis (Lua script, see config/redis.js).
 *
 * Reusable on any Express route, in any service:
 *   router.post('/signin', rateLimit({ name: 'signin:ip', windowSeconds: 60, max: 5 }), signin);
 *
 * @param {object}   options
 * @param {string}   options.name           Namespace of the limiter (part of the Redis key)
 * @param {number}   options.windowSeconds  Window length
 * @param {number}   options.max            Max requests per window per key
 * @param {Function} [options.keyGenerator] (req) => string | null. Default: client IP.
 *                                          Returning null skips limiting for that request.
 * @param {string}   [options.message]      Error message returned with HTTP 429
 *
 * Fail-open: if Redis is unreachable the request is let through (and logged), so a cache
 * outage cannot take the whole API down.
 */
export const rateLimit = ({
  name,
  windowSeconds,
  max,
  keyGenerator = (req) => req.ip,
  message = 'Too many requests. Please try again later.',
}) => {
  const windowMs = windowSeconds * 1000;

  return async (req, res, next) => {
    let identifier;
    try {
      identifier = keyGenerator(req);
    } catch {
      identifier = null;
    }
    if (!identifier) return next();

    const now = Date.now();
    const key = `rl:${name}:${identifier}`;

    let allowed = true;
    let count = 0;
    let retryAfterMs = 0;

    try {
      const result = await redis.slidingWindowLimit(
        key,
        String(now),
        String(windowMs),
        String(max),
        `${now}-${randomUUID()}`
      );
      allowed = Number(result[0]) === 1;
      count = Number(result[1]);
      retryAfterMs = Number(result[2]);
    } catch (error) {
      console.warn(`[RateLimit:${name}] Redis unavailable, allowing request:`, error.message);
      return next();
    }

    res.set('X-RateLimit-Limit', String(max));
    res.set('X-RateLimit-Remaining', String(Math.max(0, max - count)));

    if (!allowed) {
      const retryAfter = Math.max(1, Math.ceil(retryAfterMs / 1000));
      res.set('Retry-After', String(retryAfter));
      return res.status(429).json({
        success: false,
        code: 'RATE_LIMITED',
        message,
        retryAfter,
      });
    }

    return next();
  };
};

/** Key generator: normalised, hashed email from the body (keeps raw emails out of Redis keys). */
export const emailKey = (req) => {
  const email = req.body?.email;
  if (typeof email !== 'string' || !email.trim()) return null;
  return createHash('sha256').update(email.trim().toLowerCase()).digest('hex').slice(0, 32);
};

/** Key generator: authenticated user id (use after verifyAccessToken). */
export const userIdKey = (req) => req.user?.userId || null;

