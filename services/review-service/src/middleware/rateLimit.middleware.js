import { randomUUID } from 'crypto';
import { redis } from '../config/redis.js';

/**
 * Sliding-window-log rate limiter backed by Upstash Redis (Lua script, see config/redis.js).
 * Same algorithm as auth-service / order-service. Fail-open when Redis is unreachable.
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
    let allowed = true;
    let count = 0;
    let retryAfterMs = 0;

    try {
      const result = await redis.slidingWindowLimit(
        `rl:${name}:${identifier}`,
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
      return res.status(429).json({ success: false, code: 'RATE_LIMITED', message, retryAfter });
    }
    return next();
  };
};

export const userIdKey = (req) => req.user?.userId || null;
