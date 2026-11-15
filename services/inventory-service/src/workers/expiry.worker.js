import { redis, EXPIRIES_KEY } from '../config/redis.js';
import { query } from '../config/db.js';
import { expireReservationById } from '../services/inventory.service.js';

const SWEEP_INTERVAL_MS = Number(process.env.EXPIRY_SWEEP_INTERVAL_MS) || 10000;
const DB_FALLBACK_INTERVAL_MS = Number(process.env.EXPIRY_DB_FALLBACK_INTERVAL_MS) || 60000;
const BATCH_SIZE = 50;

let running = false;
let lastDbSweep = 0;

const expireAll = async (reservationIds) => {
  let released = 0;
  for (const id of reservationIds) {
    const result = await expireReservationById(id);
    if (result.success && result.changed) {
      released += 1;
      console.log(`[Expiry Worker] Reservation ${id} expired -> stock returned.`);
    }
    // Whatever the outcome it is no longer RESERVED, never look at it again
    if (result.success || result.error_code === 'NOT_FOUND') {
      redis.zrem(EXPIRIES_KEY, id).catch(() => {});
    }
  }
  return released;
};

/**
 * Safety net for the "15 minute hold" (works with or without RabbitMQ):
 *   1. every EXPIRY_SWEEP_INTERVAL_MS: reservations whose score in the Redis ZSET is due
 *   2. every EXPIRY_DB_FALLBACK_INTERVAL_MS: ask NeonDB directly (covers a flushed Redis)
 * Releasing is idempotent, so overlapping with the RabbitMQ DLX consumer is harmless.
 */
const sweep = async () => {
  if (running) return;
  running = true;

  try {
    try {
      const due = await redis.zrangebyscore(EXPIRIES_KEY, '-inf', Date.now(), 'LIMIT', 0, BATCH_SIZE);
      if (due.length > 0) await expireAll(due);
    } catch (error) {
      console.warn(`[Expiry Worker] Redis sweep skipped: ${error.message}`);
    }

    if (Date.now() - lastDbSweep >= DB_FALLBACK_INTERVAL_MS) {
      lastDbSweep = Date.now();
      try {
        const result = await query(
          `SELECT id FROM stock_reservations
           WHERE status = 'RESERVED' AND expires_at <= NOW()
           ORDER BY expires_at LIMIT $1`,
          [BATCH_SIZE]
        );
        if (result.rowCount > 0) await expireAll(result.rows.map((r) => r.id));
      } catch (error) {
        console.warn(`[Expiry Worker] DB sweep skipped: ${error.message}`);
      }
    }
  } finally {
    running = false;
  }
};

export const startExpiryWorker = () => {
  console.log(
    `[Expiry Worker] started (Redis ZSET every ${SWEEP_INTERVAL_MS}ms, DB fallback every ${DB_FALLBACK_INTERVAL_MS}ms)`
  );
  const timer = setInterval(sweep, SWEEP_INTERVAL_MS);
  timer.unref?.();
  sweep();
  return timer;
};
