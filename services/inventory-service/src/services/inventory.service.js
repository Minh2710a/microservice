import { randomUUID } from 'crypto';
import { query, withTransaction } from '../config/db.js';
import {
  redis,
  stockKey,
  lockKey,
  skuIdFromStockKey,
  LOCK_TTL_SECONDS,
  EXPIRIES_KEY,
} from '../config/redis.js';
import { publish, rabbitEnabled } from '../config/rabbitmq.js';

export const LOCK_STRATEGY = process.env.LOCK_STRATEGY === 'optimistic' ? 'optimistic' : 'pessimistic';

const DEFAULT_TTL_SECONDS = 900; // 15 minutes
const MIN_TTL_SECONDS = 30;
const MAX_TTL_SECONDS = 3600;
const MAX_OPTIMISTIC_RETRIES = 12;

const SNAPSHOT_COLUMNS = `sku_id, spu_id, seller_id, seller_name, product_title, variant_label,
  thumbnail_url, unit_price, available_stock, reserved_stock, low_stock_threshold, is_flash_sale`;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const clampTtl = (ttl) => Math.min(Math.max(Number(ttl) || DEFAULT_TTL_SECONDS, MIN_TTL_SECONDS), MAX_TTL_SECONDS);

class BusinessError extends Error {
  constructor(code, message, extra = {}) {
    super(message);
    this.code = code;
    this.extra = extra;
  }
}

const fail = (error_code, message, extra = {}) => ({ success: false, error_code, message, ...extra });

const toSnapshot = (row, quantity = 0) => ({
  sku_id: row.sku_id,
  spu_id: row.spu_id,
  seller_id: row.seller_id,
  seller_name: row.seller_name,
  product_title: row.product_title,
  variant_label: row.variant_label || '',
  thumbnail_url: row.thumbnail_url || '',
  unit_price: Number(row.unit_price),
  quantity,
  available_stock: Number(row.available_stock),
});

/** Merge duplicate SKUs and validate quantities. Returns [{ sku_id, quantity }] sorted by sku_id. */
const normalizeItems = (items) => {
  const merged = new Map();
  for (const item of items || []) {
    const skuId = typeof item?.sku_id === 'string' ? item.sku_id.trim() : '';
    const quantity = Number(item?.quantity);
    if (!skuId || !Number.isInteger(quantity) || quantity <= 0) return null;
    merged.set(skuId, (merged.get(skuId) || 0) + quantity);
  }
  if (merged.size === 0) return null;
  return [...merged.entries()]
    .map(([sku_id, quantity]) => ({ sku_id, quantity }))
    .sort((a, b) => (a.sku_id < b.sku_id ? -1 : 1));
};

/* ------------------------------------------------------------------ */
/* Redis helpers (Tier 1)                                              */
/* ------------------------------------------------------------------ */

/** Make sure every SKU has a Redis stock key (lazy warm-up from NeonDB, never overwrites). */
const ensureStockKeys = async (rows) => {
  const keys = rows.map((r) => stockKey(r.sku_id));
  const values = await redis.mget(keys);
  const pipeline = redis.pipeline();
  let missing = false;
  values.forEach((value, index) => {
    if (value === null) {
      pipeline.set(keys[index], Number(rows[index].available_stock), 'NX');
      missing = true;
    }
  });
  if (missing) await pipeline.exec();
};

/** Give stock back to Redis (idempotent through the lock key). Best effort. */
const releaseRedisStock = async (reservationId, items) => {
  try {
    await redis.multiRelease(
      items.length + 1,
      lockKey(reservationId),
      ...items.map((i) => stockKey(i.sku_id)),
      '0',
      ...items.map((i) => String(i.quantity))
    );
  } catch (error) {
    console.warn(`[Inventory] Redis release failed for reservation ${reservationId}: ${error.message}`);
  }
};

/** Re-seed every Redis stock key from NeonDB (source of truth). */
export const syncRedisFromDb = async () => {
  const result = await query('SELECT sku_id, available_stock FROM inventory');
  if (result.rows.length === 0) return 0;
  const pipeline = redis.pipeline();
  result.rows.forEach((row) => pipeline.set(stockKey(row.sku_id), Number(row.available_stock)));
  await pipeline.exec();
  return result.rows.length;
};

/* ------------------------------------------------------------------ */
/* Tier 2: NeonDB deduction                                            */
/* ------------------------------------------------------------------ */

const writeLedger = (client, { skuId, orderId, type, delta, after }) =>
  client.query(
    `INSERT INTO inventory_ledger
       (sku_id, order_id, change_type, quantity_delta, available_after, reserved_after)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [skuId, orderId, type, delta, after.available_stock, after.reserved_stock]
  );

/**
 * Move `qty` from available -> reserved for one SKU.
 *  optimistic : UPDATE ... WHERE version = $3 AND available_stock >= $1 (retry on version clash)
 *  pessimistic: rows were locked with SELECT ... FOR UPDATE before, plain guarded UPDATE
 */
const deductStock = async (client, skuId, qty) => {
  if (LOCK_STRATEGY === 'pessimistic') {
    const updated = await client.query(
      `UPDATE inventory
       SET available_stock = available_stock - $1,
           reserved_stock  = reserved_stock + $1,
           version = version + 1, updated_at = NOW()
       WHERE sku_id = $2 AND available_stock >= $1
       RETURNING available_stock, reserved_stock`,
      [qty, skuId]
    );
    if (updated.rowCount === 0) throw new BusinessError('OUT_OF_STOCK', 'Not enough stock.', { sku_id: skuId });
    return updated.rows[0];
  }

  for (let attempt = 0; attempt < MAX_OPTIMISTIC_RETRIES; attempt += 1) {
    const current = await client.query('SELECT available_stock, version FROM inventory WHERE sku_id = $1', [skuId]);
    if (current.rowCount === 0) throw new BusinessError('SKU_NOT_FOUND', 'SKU not found.', { sku_id: skuId });
    if (current.rows[0].available_stock < qty) {
      throw new BusinessError('OUT_OF_STOCK', 'Not enough stock.', { sku_id: skuId });
    }

    const updated = await client.query(
      `UPDATE inventory
       SET available_stock = available_stock - $1,
           reserved_stock  = reserved_stock + $1,
           version = version + 1, updated_at = NOW()
       WHERE sku_id = $2 AND version = $3 AND available_stock >= $1
       RETURNING available_stock, reserved_stock`,
      [qty, skuId, current.rows[0].version]
    );
    if (updated.rowCount === 1) return updated.rows[0];

    // Somebody else changed the row between our SELECT and UPDATE: back off and retry
    await sleep(10 + Math.floor(Math.random() * 20));
  }
  throw new BusinessError('INTERNAL', 'Too much contention on this SKU, please retry.', { sku_id: skuId });
};

/* ------------------------------------------------------------------ */
/* Reservation lifecycle                                               */
/* ------------------------------------------------------------------ */

const loadReservationItems = async (reservationId, client = null) => {
  const run = client ? client.query.bind(client) : query;
  const result = await run(
    `SELECT sku_id, quantity FROM stock_reservation_items WHERE reservation_id = $1 ORDER BY sku_id`,
    [reservationId]
  );
  return result.rows.map((r) => ({ sku_id: r.sku_id, quantity: Number(r.quantity) }));
};

const replayExistingReservation = async (reservation) => {
  if (reservation.status !== 'RESERVED') {
    return fail('RESERVATION_NOT_ACTIVE', `Reservation is already ${reservation.status}.`, {
      reservation_id: reservation.id,
    });
  }
  const items = await query(
    `SELECT i.sku_id, i.quantity, v.spu_id, v.seller_id, v.seller_name, v.product_title,
            v.variant_label, v.thumbnail_url, i.unit_price, v.available_stock
     FROM stock_reservation_items i JOIN inventory v ON v.sku_id = i.sku_id
     WHERE i.reservation_id = $1 ORDER BY i.sku_id`,
    [reservation.id]
  );
  return {
    success: true,
    reservation_id: reservation.id,
    expires_at: new Date(reservation.expires_at).toISOString(),
    snapshots: items.rows.map((r) => toSnapshot(r, Number(r.quantity))),
  };
};

/**
 * Reserve stock for an order (Saga step 2).
 *  1. Tier 1: Redis Lua script takes the stock atomically (499 of 500 requests stop here).
 *  2. Tier 2: NeonDB transaction (optimistic / pessimistic locking) makes it durable.
 * If Tier 2 fails, Tier 1 is rolled back.
 */
export const reserveStock = async ({ orderId, userId, items, ttlSeconds }) => {
  const normalized = normalizeItems(items);
  if (!orderId || !userId || !normalized) {
    return fail('INVALID_ITEMS', 'order_id, user_id and at least one valid item are required.');
  }

  // Idempotent replay (the order-service may retry the call)
  const existing = await query('SELECT id, status, expires_at FROM stock_reservations WHERE order_id = $1', [orderId]);
  if (existing.rowCount > 0) return replayExistingReservation(existing.rows[0]);

  const skuIds = normalized.map((i) => i.sku_id);
  const rowsResult = await query(`SELECT ${SNAPSHOT_COLUMNS} FROM inventory WHERE sku_id = ANY($1::varchar[]) ORDER BY sku_id`, [skuIds]);
  const rowsBySku = new Map(rowsResult.rows.map((r) => [r.sku_id, r]));
  const missing = skuIds.find((id) => !rowsBySku.has(id));
  if (missing) return fail('SKU_NOT_FOUND', `SKU ${missing} does not exist.`, { failed_sku_id: missing });

  const reservationId = randomUUID();
  const ttl = clampTtl(ttlSeconds);

  /* ---- Tier 1: Redis (fail-open to DB-only if Redis is unreachable) ---- */
  let redisReserved = false;
  try {
    await ensureStockKeys(rowsResult.rows);
    const result = await redis.multiReserve(
      normalized.length + 1,
      lockKey(reservationId),
      ...normalized.map((i) => stockKey(i.sku_id)),
      String(LOCK_TTL_SECONDS),
      ...normalized.map((i) => String(i.quantity))
    );

    const code = Number(result[0]);
    if (code === 0) {
      const failedSku = skuIdFromStockKey(String(result[1]));
      return fail('OUT_OF_STOCK', `Not enough stock for ${failedSku}.`, { failed_sku_id: failedSku });
    }
    if (code === -1) {
      return fail('INTERNAL', 'Stock cache is not ready, please retry.');
    }
    redisReserved = true;
  } catch (error) {
    console.warn(`[Inventory] Redis tier unavailable, continuing with NeonDB only: ${error.message}`);
  }

  /* ---- Tier 2: NeonDB ---- */
  try {
    const lowStockHits = [];
    const expiresAt = await withTransaction(async (client) => {
      if (LOCK_STRATEGY === 'pessimistic') {
        // Always lock in sku_id order => two orders can never deadlock each other
        await client.query(
          'SELECT sku_id FROM inventory WHERE sku_id = ANY($1::varchar[]) ORDER BY sku_id FOR UPDATE',
          [skuIds]
        );
      }

      const deducted = [];
      for (const item of normalized) {
        const after = await deductStock(client, item.sku_id, item.quantity);
        deducted.push({ item, after });
        const snap = rowsBySku.get(item.sku_id);
        if (Number(after.available_stock) <= Number(snap.low_stock_threshold)) {
          lowStockHits.push({
            skuId: item.sku_id,
            spuId: snap.spu_id,
            sellerId: snap.seller_id,
            productTitle: snap.product_title,
            variantLabel: snap.variant_label,
            availableStock: Number(after.available_stock),
          });
        }
      }

      const reservation = await client.query(
        `INSERT INTO stock_reservations (id, order_id, user_id, status, expires_at)
         VALUES ($1, $2, $3, 'RESERVED', NOW() + make_interval(secs => $4))
         RETURNING expires_at`,
        [reservationId, orderId, userId, ttl]
      );

      for (const { item, after } of deducted) {
        await client.query(
          `INSERT INTO stock_reservation_items (reservation_id, sku_id, quantity, unit_price)
           VALUES ($1, $2, $3, $4)`,
          [reservationId, item.sku_id, item.quantity, rowsBySku.get(item.sku_id).unit_price]
        );
        await writeLedger(client, {
          skuId: item.sku_id,
          orderId,
          type: 'RESERVE',
          delta: -item.quantity,
          after,
        });
      }

      return reservation.rows[0].expires_at;
    });

    // Schedule the automatic release (best effort, the DB sweeper is the safety net)
    redis.zadd(EXPIRIES_KEY, new Date(expiresAt).getTime(), reservationId).catch((err) =>
      console.warn(`[Inventory] Could not schedule expiry in Redis: ${err.message}`)
    );
    if (rabbitEnabled()) {
      publish('x.inventory.wait', 'reservation.wait', { reservationId, orderId }, { expiration: String(ttl * 1000) });
    }
    for (const hit of lowStockHits) {
      publish('x.domain.events', 'inventory.low_stock', hit);
    }

    return {
      success: true,
      reservation_id: reservationId,
      expires_at: new Date(expiresAt).toISOString(),
      snapshots: normalized.map((i) => toSnapshot(rowsBySku.get(i.sku_id), i.quantity)),
    };
  } catch (error) {
    if (redisReserved) await releaseRedisStock(reservationId, normalized);

    if (error instanceof BusinessError) {
      return fail(error.code, error.message, { failed_sku_id: error.extra.sku_id || '' });
    }
    // Two parallel calls for the same order: the loser hits UNIQUE(order_id)
    if (error.code === '23505') {
      const again = await query('SELECT id, status, expires_at FROM stock_reservations WHERE order_id = $1', [orderId]);
      if (again.rowCount > 0) return replayExistingReservation(again.rows[0]);
    }
    console.error('[Inventory] reserveStock failed:', error.message);
    return fail('INTERNAL', 'Could not reserve stock.');
  }
};

/**
 * Payment succeeded: turn reserved stock into sold stock.
 * Idempotent. Allowed while the reservation is still RESERVED even if the 15 minutes just
 * elapsed (the stock has not been given to anybody else yet, and we already took the money).
 */
export const commitReservation = async ({ reservationId, orderId }) => {
  try {
    const outcome = await withTransaction(async (client) => {
      const found = await client.query(
        'SELECT id, order_id, status FROM stock_reservations WHERE id = $1 FOR UPDATE',
        [reservationId]
      );
      if (found.rowCount === 0) return { notFound: true };
      const reservation = found.rows[0];
      if (orderId && reservation.order_id !== orderId) return { mismatch: true };

      if (reservation.status === 'COMMITTED') return { status: 'COMMITTED', changed: false };
      if (reservation.status !== 'RESERVED') return { status: reservation.status, changed: false, notActive: true };

      const items = await loadReservationItems(reservationId, client);
      for (const item of items) {
        const updated = await client.query(
          `UPDATE inventory
           SET reserved_stock = reserved_stock - $1, version = version + 1, updated_at = NOW()
           WHERE sku_id = $2 AND reserved_stock >= $1
           RETURNING available_stock, reserved_stock`,
          [item.quantity, item.sku_id]
        );
        if (updated.rowCount === 0) throw new Error(`Reserved stock mismatch for ${item.sku_id}`);
        await writeLedger(client, {
          skuId: item.sku_id,
          orderId: reservation.order_id,
          type: 'COMMIT',
          delta: 0,
          after: updated.rows[0],
        });
      }

      await client.query(
        `UPDATE stock_reservations SET status = 'COMMITTED', committed_at = NOW() WHERE id = $1`,
        [reservationId]
      );
      return { status: 'COMMITTED', changed: true };
    });

    if (outcome.notFound) {
      return { success: false, status: '', changed: false, error_code: 'NOT_FOUND', message: 'Reservation not found.' };
    }
    if (outcome.mismatch) {
      return { success: false, status: '', changed: false, error_code: 'ORDER_MISMATCH', message: 'Reservation belongs to another order.' };
    }
    if (outcome.notActive) {
      return {
        success: false,
        status: outcome.status,
        changed: false,
        error_code: 'RESERVATION_NOT_ACTIVE',
        message: `Reservation is ${outcome.status}.`,
      };
    }

    // Stock is sold: Redis already has the lower number, only the guard + schedule go away
    redis.del(lockKey(reservationId)).catch(() => {});
    redis.zrem(EXPIRIES_KEY, reservationId).catch(() => {});

    return { success: true, status: 'COMMITTED', changed: outcome.changed, message: 'Reservation committed.' };
  } catch (error) {
    console.error('[Inventory] commitReservation failed:', error.message);
    return { success: false, status: '', changed: false, error_code: 'INTERNAL', message: 'Could not commit reservation.' };
  }
};

/**
 * Give reserved stock back (payment failed / cancelled / 15 minutes elapsed).
 * Idempotent: the `status = 'RESERVED'` check guarantees stock is returned exactly once even
 * if the RabbitMQ DLX message and the sweepers fire at the same time.
 */
export const releaseReservation = async ({ reservationId, orderId, reason, expired = false }) => {
  const finalStatus = expired ? 'EXPIRED' : 'RELEASED';

  try {
    const outcome = await withTransaction(async (client) => {
      const found = await client.query(
        'SELECT id, order_id, status FROM stock_reservations WHERE id = $1 FOR UPDATE',
        [reservationId]
      );
      if (found.rowCount === 0) return { notFound: true };
      const reservation = found.rows[0];
      if (orderId && reservation.order_id !== orderId) return { mismatch: true };

      if (reservation.status !== 'RESERVED') {
        // Already released / expired / committed -> nothing to give back
        return { status: reservation.status, changed: false, orderId: reservation.order_id };
      }

      const items = await loadReservationItems(reservationId, client);
      const backInStock = [];
      for (const item of items) {
        const updated = await client.query(
          `UPDATE inventory
           SET available_stock = available_stock + $1,
               reserved_stock  = reserved_stock - $1,
               version = version + 1, updated_at = NOW()
           WHERE sku_id = $2 AND reserved_stock >= $1
           RETURNING sku_id, spu_id, product_title, variant_label, available_stock, reserved_stock`,
          [item.quantity, item.sku_id]
        );
        if (updated.rowCount === 0) throw new Error(`Reserved stock mismatch for ${item.sku_id}`);
        const row = updated.rows[0];
        if (Number(row.available_stock) - item.quantity === 0 && Number(row.available_stock) > 0) {
          backInStock.push({
            skuId: row.sku_id,
            spuId: row.spu_id,
            productTitle: row.product_title,
            variantLabel: row.variant_label,
            availableStock: Number(row.available_stock),
          });
        }
        await writeLedger(client, {
          skuId: item.sku_id,
          orderId: reservation.order_id,
          type: expired ? 'EXPIRE' : 'RELEASE',
          delta: item.quantity,
          after: row,
        });
      }

      await client.query(
        `UPDATE stock_reservations
         SET status = $2, released_reason = $3, released_at = NOW()
         WHERE id = $1`,
        [reservationId, finalStatus, reason || (expired ? 'EXPIRED' : 'RELEASED')]
      );
      return { status: finalStatus, changed: true, orderId: reservation.order_id, items, backInStock };
    });

    if (outcome.notFound) {
      return { success: false, status: '', changed: false, error_code: 'NOT_FOUND', message: 'Reservation not found.' };
    }
    if (outcome.mismatch) {
      return { success: false, status: '', changed: false, error_code: 'ORDER_MISMATCH', message: 'Reservation belongs to another order.' };
    }

    if (outcome.changed) {
      await releaseRedisStock(reservationId, outcome.items);
      redis.zrem(EXPIRIES_KEY, reservationId).catch(() => {});

      if (expired && rabbitEnabled()) {
        publish('x.domain.events', 'inventory.reservation.expired', {
          reservationId,
          orderId: outcome.orderId,
        });
      }
      for (const b of outcome.backInStock || []) {
        publish('x.domain.events', 'inventory.back_in_stock', b);
      }
    }

    // A committed reservation can never be released: report it as a refusal
    if (outcome.status === 'COMMITTED') {
      return {
        success: false,
        status: 'COMMITTED',
        changed: false,
        error_code: 'RESERVATION_COMMITTED',
        message: 'Reservation is already committed.',
      };
    }

    return { success: true, status: outcome.status, changed: outcome.changed, message: 'Reservation released.' };
  } catch (error) {
    console.error('[Inventory] releaseReservation failed:', error.message);
    return { success: false, status: '', changed: false, error_code: 'INTERNAL', message: 'Could not release reservation.' };
  }
};

/** Release a reservation knowing only its id (used by the expiry workers / DLX consumer). */
export const expireReservationById = async (reservationId) =>
  releaseReservation({ reservationId, reason: 'EXPIRED', expired: true });

/* ------------------------------------------------------------------ */
/* Reads                                                               */
/* ------------------------------------------------------------------ */

export const getSkuSnapshots = async (skuIds) => {
  const ids = [...new Set((skuIds || []).filter((id) => typeof id === 'string' && id))];
  if (ids.length === 0) return [];
  const result = await query(`SELECT ${SNAPSHOT_COLUMNS} FROM inventory WHERE sku_id = ANY($1::varchar[])`, [ids]);
  return result.rows.map((row) => toSnapshot(row));
};

const publicSku = (row) => ({
  sku_id: row.sku_id,
  spu_id: row.spu_id,
  seller_id: row.seller_id,
  seller_name: row.seller_name,
  product_title: row.product_title,
  variant_label: row.variant_label,
  thumbnail_url: row.thumbnail_url,
  unit_price: Number(row.unit_price),
  available_stock: Number(row.available_stock),
  is_flash_sale: row.is_flash_sale,
});

export const listSkus = async () => {
  const result = await query(
    `SELECT ${SNAPSHOT_COLUMNS} FROM inventory ORDER BY is_flash_sale DESC, seller_name, product_title, variant_label`
  );
  return result.rows.map(publicSku);
};

export const getSku = async (skuId) => {
  const result = await query(`SELECT ${SNAPSHOT_COLUMNS} FROM inventory WHERE sku_id = $1`, [skuId]);
  return result.rows[0] ? publicSku(result.rows[0]) : null;
};

/** Demo helper: put a flash-sale SKU back to `stock` available units (DB + Redis). */
export const resetFlashSale = async (skuId, stock) => {
  const updated = await query(
    `UPDATE inventory SET available_stock = $2, version = version + 1, updated_at = NOW()
     WHERE sku_id = $1 AND is_flash_sale = TRUE
     RETURNING ${SNAPSHOT_COLUMNS}`,
    [skuId, stock]
  );
  if (updated.rowCount === 0) return null;

  try {
    await redis.set(stockKey(skuId), stock);
  } catch (error) {
    console.warn(`[Inventory] Could not update Redis stock for ${skuId}: ${error.message}`);
  }
  return publicSku(updated.rows[0]);
};

/* ------------------------------------------------------------------ */
/* Seller Central                                                      */
/* ------------------------------------------------------------------ */

const MAX_RESTOCK = 10000;

const sellerItem = (row) => ({
  ...publicSku(row),
  reserved_stock: Number(row.reserved_stock),
  low_stock_threshold: Number(row.low_stock_threshold),
  low_stock: Number(row.available_stock) <= Number(row.low_stock_threshold),
});

/** A seller's own SKUs (admins see everything). Low-stock items first. */
export const listSellerItems = async ({ userId, isAdmin, lowStockOnly = false }) => {
  const conditions = [];
  const params = [];
  if (!isAdmin) {
    params.push(userId);
    conditions.push(`seller_id = $${params.length}`);
  }
  if (lowStockOnly) conditions.push('available_stock <= low_stock_threshold');

  const result = await query(
    `SELECT ${SNAPSHOT_COLUMNS} FROM inventory
     ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}
     ORDER BY (available_stock <= low_stock_threshold) DESC, available_stock ASC, product_title`,
    params
  );
  return result.rows.map(sellerItem);
};

/**
 * Add units to a SKU and/or change its low-stock threshold (DB first, then the Redis mirror).
 * @returns {Promise<{error?: {status:number, code:string, message:string}, sku?: object}>}
 */
export const restockSku = async ({ skuId, userId, isAdmin, quantityAdd = 0, lowStockThreshold = null }) => {
  const add = Number(quantityAdd);
  const threshold = lowStockThreshold === null || lowStockThreshold === undefined ? null : Number(lowStockThreshold);

  if (!Number.isInteger(add) || add < 0 || add > MAX_RESTOCK) {
    return { error: { status: 400, code: 'INVALID_QUANTITY', message: `quantity_add must be a whole number between 0 and ${MAX_RESTOCK}.` } };
  }
  if (threshold !== null && (!Number.isInteger(threshold) || threshold < 0 || threshold > 100000)) {
    return { error: { status: 400, code: 'INVALID_THRESHOLD', message: 'low_stock_threshold must be a whole number of 0 or more.' } };
  }
  if (add === 0 && threshold === null) {
    return { error: { status: 400, code: 'NOTHING_TO_UPDATE', message: 'Send quantity_add and/or low_stock_threshold.' } };
  }

  const outcome = await withTransaction(async (client) => {
    const found = await client.query('SELECT seller_id FROM inventory WHERE sku_id = $1 FOR UPDATE', [skuId]);
    // Another seller's SKU looks exactly like a missing one
    if (found.rowCount === 0 || (!isAdmin && found.rows[0].seller_id !== userId)) return null;

    const updated = await client.query(
      `UPDATE inventory
       SET available_stock = available_stock + $2,
           low_stock_threshold = COALESCE($3, low_stock_threshold),
           version = version + 1, updated_at = NOW()
       WHERE sku_id = $1
       RETURNING ${SNAPSHOT_COLUMNS}`,
      [skuId, add, threshold]
    );
    await writeLedger(client, {
      skuId,
      orderId: null,
      type: add > 0 ? 'RESTOCK' : 'ADJUST',
      delta: add,
      after: updated.rows[0],
    });
    return updated.rows[0];
  });

  if (!outcome) return { error: { status: 404, code: 'SKU_NOT_FOUND', message: 'SKU not found.' } };

  if (add > 0) {
    try {
      await redis.restockStock(1, stockKey(skuId), String(add), String(outcome.available_stock));
    } catch (error) {
      console.warn(`[Inventory] Could not update Redis stock for ${skuId}: ${error.message}`);
    }
    if (Number(outcome.available_stock) - add === 0 && Number(outcome.available_stock) > 0) {
      publish('x.domain.events', 'inventory.back_in_stock', {
        skuId: outcome.sku_id,
        spuId: outcome.spu_id,
        productTitle: outcome.product_title,
        variantLabel: outcome.variant_label,
        availableStock: Number(outcome.available_stock),
      });
    }
  }
  return { sku: sellerItem(outcome) };
};

/** Sellers that sell a product (spu). */
export const getSpuSellers = async (spuId) => {
  if (!spuId) return [];
  const result = await query('SELECT DISTINCT seller_id, seller_name FROM inventory WHERE spu_id = $1', [spuId]);
  return result.rows.map((r) => ({ seller_id: r.seller_id, seller_name: r.seller_name }));
};

/**
 * Return already-committed stock when a seller cancels a CONFIRMED sub-order.
 * Idempotent per `subOrderId` (checked inside the same transaction after locking the SKUs).
 */
export const returnStock = async ({ subOrderId, orderId, items, reason }) => {
  const normalized = normalizeItems(items);
  if (!subOrderId || !orderId || !normalized) {
    return { success: false, changed: false, error_code: 'INVALID_ITEMS', message: 'sub_order_id, order_id and items are required.' };
  }

  const marker = `CANCEL_SUB_ORDER:${subOrderId}`;
  const skuIds = normalized.map((i) => i.sku_id);

  try {
    const outcome = await withTransaction(async (client) => {
      // Lock SKUs in sku_id order first so concurrent retries for the same sub-order serialize
      const locked = await client.query(
        'SELECT sku_id FROM inventory WHERE sku_id = ANY($1::varchar[]) ORDER BY sku_id FOR UPDATE',
        [skuIds]
      );
      if (locked.rowCount !== skuIds.length) {
        return { notFound: true };
      }

      const already = await client.query(
        `SELECT 1 FROM inventory_ledger WHERE order_id = $1 AND note = $2 LIMIT 1`,
        [orderId, marker]
      );
      if (already.rowCount > 0) return { changed: false, returned: [] };

      const returned = [];
      for (const item of normalized) {
        const updated = await client.query(
          `UPDATE inventory
           SET available_stock = available_stock + $1, version = version + 1, updated_at = NOW()
           WHERE sku_id = $2
           RETURNING available_stock, reserved_stock`,
          [item.quantity, item.sku_id]
        );
        await client.query(
          `INSERT INTO inventory_ledger
             (sku_id, order_id, change_type, quantity_delta, available_after, reserved_after, note)
           VALUES ($1, $2, 'RESTOCK', $3, $4, $5, $6)`,
          [item.sku_id, orderId, item.quantity, updated.rows[0].available_stock, updated.rows[0].reserved_stock, marker]
        );
        returned.push({ skuId: item.sku_id, quantity: item.quantity, availableAfter: Number(updated.rows[0].available_stock) });
      }
      return { changed: true, returned };
    });

    if (outcome.notFound) {
      return { success: false, changed: false, error_code: 'SKU_NOT_FOUND', message: 'One or more SKUs were not found.' };
    }

    if (outcome.changed) {
      for (const r of outcome.returned) {
        try {
          await redis.restockStock(1, stockKey(r.skuId), String(r.quantity), String(r.availableAfter));
        } catch (error) {
          console.warn(`[Inventory] Could not mirror returned stock to Redis for ${r.skuId}: ${error.message}`);
        }
      }
      console.log(`[Inventory] Returned stock for cancelled sub-order ${subOrderId} (${reason || 'seller cancelled'}).`);
    }

    return {
      success: true,
      changed: outcome.changed,
      error_code: '',
      message: outcome.changed ? 'Stock returned.' : 'Stock was already returned.',
    };
  } catch (error) {
    console.error('[Inventory] returnStock failed:', error.message);
    return { success: false, changed: false, error_code: 'INTERNAL', message: 'Could not return stock.' };
  }
};

const DATA_IMAGE_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/;
const MAX_DATA_URL_LEN = 650_000; // ~480KB compressed image

/**
 * Seller Central: update or remove a SKU's product image (`thumbnail_url`).
 * Accepts either an https:// / http:// image URL or a compressed data:image/* base64 URI
 * produced by client-side resize/compression.
 */
export const updateSkuImage = async ({ skuId, userId, isAdmin, thumbnailUrl }) => {
  const raw = thumbnailUrl == null ? '' : String(thumbnailUrl).trim();
  let normalized = null;

  if (raw.length > 0) {
    if (DATA_IMAGE_RE.test(raw)) {
      if (raw.length > MAX_DATA_URL_LEN) {
        return { error: { status: 400, code: 'IMAGE_TOO_LARGE', message: 'Uploaded image is too large (max ~450KB after compression).' } };
      }
      normalized = raw;
    } else {
      if (raw.length > 2048) {
        return { error: { status: 400, code: 'INVALID_IMAGE_URL', message: 'Image URL is too long (max 2048 characters).' } };
      }
      try {
        const parsed = new URL(raw);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          return { error: { status: 400, code: 'INVALID_IMAGE_URL', message: 'Image URL must start with http:// or https://.' } };
        }
        normalized = parsed.toString();
      } catch {
        return { error: { status: 400, code: 'INVALID_IMAGE_URL', message: 'Invalid image URL format.' } };
      }
    }
  }

  const found = await query('SELECT sku_id, seller_id FROM inventory WHERE sku_id = $1', [skuId]);
  if (found.rowCount === 0) {
    return { error: { status: 404, code: 'SKU_NOT_FOUND', message: 'SKU not found.' } };
  }
  if (!isAdmin && found.rows[0].seller_id !== userId) {
    return { error: { status: 403, code: 'FORBIDDEN', message: 'You can only update images for your own products.' } };
  }

  const updated = await query(
    `UPDATE inventory
     SET thumbnail_url = $1, updated_at = NOW()
     WHERE sku_id = $2
     RETURNING sku_id, spu_id, seller_id, seller_name, product_title, variant_label, thumbnail_url,
               unit_price, available_stock, reserved_stock, low_stock_threshold, is_flash_sale, updated_at`,
    [normalized, skuId]
  );

  const r = updated.rows[0];
  return {
    sku: {
      ...r,
      unit_price: Number(r.unit_price),
      available_stock: Number(r.available_stock),
      reserved_stock: Number(r.reserved_stock),
      low_stock_threshold: Number(r.low_stock_threshold),
      low_stock: Number(r.available_stock) <= Number(r.low_stock_threshold),
    },
  };
};

/**
 * Seller Central: delete a SKU (seller can delete own SKUs; admin can delete any SKU).
 * Blocks deletion if there are active checkout reservations (`reserved_stock > 0`).
 */
export const deleteSku = async ({ skuId, userId, isAdmin }) => {
  const found = await query(
    'SELECT sku_id, seller_id, product_title, reserved_stock FROM inventory WHERE sku_id = $1',
    [skuId]
  );
  if (found.rowCount === 0) {
    return { error: { status: 404, code: 'SKU_NOT_FOUND', message: 'SKU not found.' } };
  }
  const row = found.rows[0];
  if (!isAdmin && row.seller_id !== userId) {
    return { error: { status: 403, code: 'FORBIDDEN', message: 'You can only delete your own products.' } };
  }
  if (Number(row.reserved_stock) > 0) {
    return {
      error: {
        status: 409,
        code: 'HAS_ACTIVE_RESERVATIONS',
        message: 'Cannot delete this product while customers have active checkout reservations.',
      },
    };
  }

  await withTransaction(async (client) => {
    await client.query('DELETE FROM inventory_ledger WHERE sku_id = $1', [skuId]);
    await client.query('DELETE FROM stock_reservation_items WHERE sku_id = $1', [skuId]);
    await client.query('DELETE FROM inventory WHERE sku_id = $1', [skuId]);
  });

  redis.del(stockKey(skuId)).catch(() => {});

  return { deleted: { sku_id: row.sku_id, product_title: row.product_title } };
};
