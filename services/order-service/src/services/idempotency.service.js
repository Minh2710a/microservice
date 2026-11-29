import { createHash } from 'crypto';
import { redis } from '../config/redis.js';

const TTL_SECONDS = Number(process.env.IDEMPOTENCY_TTL_SECONDS) || 24 * 60 * 60;
const PROCESSING_TTL_SECONDS = 120;

const redisKey = (userId, idempotencyKey) => `idem:order:${userId}:${idempotencyKey}`;

export const IDEMPOTENCY_KEY_REGEX = /^[A-Za-z0-9_-]{8,100}$/;

/** Stable fingerprint of a checkout payload (order of items must not matter). */
export const hashRequest = (payload) => {
  const normalized = JSON.stringify({
    items: [...payload.items].sort((a, b) => (a.sku_id < b.sku_id ? -1 : 1)),
    voucher_codes: [...(payload.voucher_codes || [])].sort(),
    payment_method: payload.payment_method,
    shipping_address: payload.shipping_address,
  });
  return createHash('sha256').update(normalized).digest('hex');
};

/**
 * Claim the key before doing any work.
 * @returns {Promise<{state:'NEW'|'IN_PROGRESS'|'MISMATCH'|'COMPLETED'|'UNAVAILABLE', statusCode?:number, body?:object}>}
 *
 * UNAVAILABLE (Redis down) lets the request proceed: the UNIQUE(user_id, idempotency_key)
 * constraint on `orders` still prevents duplicate orders.
 */
export const claimKey = async (userId, idempotencyKey, requestHash) => {
  try {
    const result = await redis.claimIdempotencyKey(
      redisKey(userId, idempotencyKey),
      requestHash,
      String(PROCESSING_TTL_SECONDS)
    );

    switch (result[0]) {
      case 'NEW':
        return { state: 'NEW' };
      case 'IN_PROGRESS':
        return { state: 'IN_PROGRESS' };
      case 'MISMATCH':
        return { state: 'MISMATCH' };
      case 'COMPLETED':
        return { state: 'COMPLETED', statusCode: Number(result[1]), body: JSON.parse(result[2]) };
      default:
        return { state: 'UNAVAILABLE' };
    }
  } catch (error) {
    console.warn(`[Idempotency] Redis unavailable, relying on the database constraint: ${error.message}`);
    return { state: 'UNAVAILABLE' };
  }
};

/** Store the final response so that retries get exactly the same answer. */
export const completeKey = async (userId, idempotencyKey, statusCode, body) => {
  try {
    const key = redisKey(userId, idempotencyKey);
    await redis
      .multi()
      .hset(key, { status: 'COMPLETED', status_code: String(statusCode), body: JSON.stringify(body) })
      .expire(key, TTL_SECONDS)
      .exec();
  } catch (error) {
    console.warn(`[Idempotency] Could not store result: ${error.message}`);
  }
};

/** Give the key back (unexpected failure): the client may retry with the same key. */
export const releaseKey = async (userId, idempotencyKey) => {
  try {
    await redis.del(redisKey(userId, idempotencyKey));
  } catch (error) {
    console.warn(`[Idempotency] Could not release key: ${error.message}`);
  }
};
