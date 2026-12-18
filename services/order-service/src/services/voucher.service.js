import { query, withTransaction } from '../config/db.js';
import { redis, voucherRemKey, voucherLockKey } from '../config/redis.js';

const VOUCHER_LOCK_TTL_SECONDS = 24 * 60 * 60;
const CODE_REGEX = /^[A-Z0-9_-]{3,40}$/;
const MAX_VOUCHERS_PER_ORDER = 5;

const money = (v) => Math.round(Number(v) || 0);

/** Normalise & deduplicate an array of raw voucher codes. */
export const normalizeVoucherCodes = (raw) => {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const code = item.trim().toUpperCase();
    if (code && !seen.has(code)) {
      seen.add(code);
      out.push(code);
    }
  }
  return out;
};

/**
 * Pure sequential discount engine (Amazon / Shopee style):
 *  1. Enforce stacking: at most 1 PLATFORM voucher + at most 1 SELLER voucher per seller.
 *  2. Apply SELLER vouchers first against each matching seller package's merchandise subtotal.
 *  3. Apply PLATFORM voucher next on the remaining merchandise subtotal (or shipping for FREE_SHIPPING),
 *     distributing merchandise discount proportionally across packages so `sum(sub_order.total) === order.total`.
 *
 * @param {{ packages: Array<{seller_id:string, seller_name:string, subtotal:number, shipping:number}>, vouchers: Array<object> }} input
 */
export const calculateDiscounts = ({ packages, vouchers }) => {
  const pkgBySeller = new Map(packages.map((p) => [p.seller_id, p]));
  const sellerDiscount = new Map(packages.map((p) => [p.seller_id, 0]));
  const packageDiscount = new Map(packages.map((p) => [p.seller_id, 0]));

  const sellerVouchers = vouchers.filter((v) => v.scope === 'SELLER');
  const platformVouchers = vouchers.filter((v) => v.scope === 'PLATFORM');

  const errors = [];
  const applied = [];

  if (platformVouchers.length > 1) {
    errors.push({ code: platformVouchers[1].code, message: 'Only one platform voucher can be applied per order.' });
  }

  // ---- Step 1: Seller vouchers (one per seller) ----
  const seenSellers = new Set();
  for (const v of sellerVouchers) {
    if (seenSellers.has(v.seller_id)) {
      errors.push({ code: v.code, message: `Only one shop voucher can be applied for ${v.seller_name || 'this shop'}.` });
      continue;
    }
    const pkg = pkgBySeller.get(v.seller_id);
    if (!pkg) {
      errors.push({ code: v.code, message: `Code ${v.code} only applies to products from ${v.seller_name || 'another shop'}.` });
      continue;
    }
    const minAmount = money(v.min_order_amount);
    if (pkg.subtotal < minAmount) {
      errors.push({ code: v.code, message: `Code ${v.code} requires at least ${minAmount.toLocaleString('vi-VN')} ₫ from ${pkg.seller_name}.` });
      continue;
    }

    let amount = 0;
    if (v.discount_type === 'PERCENT') {
      amount = Math.floor((pkg.subtotal * Number(v.discount_value)) / 100);
      if (v.max_discount_amount) amount = Math.min(amount, money(v.max_discount_amount));
    } else if (v.discount_type === 'FIXED_AMOUNT') {
      amount = money(v.discount_value);
    } else if (v.discount_type === 'FREE_SHIPPING') {
      amount = Math.min(pkg.shipping, money(v.discount_value));
    }

    const cap = v.discount_type === 'FREE_SHIPPING' ? pkg.shipping : pkg.subtotal;
    amount = Math.max(0, Math.min(amount, cap));

    seenSellers.add(v.seller_id);
    if (v.discount_type !== 'FREE_SHIPPING') {
      sellerDiscount.set(v.seller_id, amount);
    }
    packageDiscount.set(v.seller_id, (packageDiscount.get(v.seller_id) || 0) + amount);
    applied.push({ voucher: v, discount_amount: amount });
  }

  // ---- Step 2: Platform voucher (sequentially on remaining subtotal / shipping) ----
  const platform = platformVouchers[0];
  if (platform && platformVouchers.length === 1) {
    const remainingBySeller = packages.map((p) => ({
      seller_id: p.seller_id,
      remaining: Math.max(0, p.subtotal - (sellerDiscount.get(p.seller_id) || 0)),
      shippingLeft: Math.max(0, p.shipping - ((packageDiscount.get(p.seller_id) || 0) - (sellerDiscount.get(p.seller_id) || 0))),
    }));
    const totalRemainingMerch = remainingBySeller.reduce((s, r) => s + r.remaining, 0);
    const totalShippingLeft = remainingBySeller.reduce((s, r) => s + r.shippingLeft, 0);
    const baseForMin = platform.discount_type === 'FREE_SHIPPING'
      ? packages.reduce((s, p) => s + p.subtotal, 0)
      : totalRemainingMerch;

    const minAmount = money(platform.min_order_amount);
    if (baseForMin < minAmount) {
      errors.push({
        code: platform.code,
        message: `Code ${platform.code} requires at least ${minAmount.toLocaleString('vi-VN')} ₫${platform.discount_type === 'FREE_SHIPPING' ? '' : ' after shop discounts'}.`,
      });
    } else {
      let amount = 0;
      if (platform.discount_type === 'FREE_SHIPPING') {
        const cap = platform.max_discount_amount ? Math.min(money(platform.discount_value), money(platform.max_discount_amount)) : money(platform.discount_value);
        amount = Math.min(totalShippingLeft, cap);
        // Distribute across packages that still have shipping left
        let leftToAllocate = amount;
        for (const r of remainingBySeller) {
          if (leftToAllocate <= 0) break;
          const share = Math.min(r.shippingLeft, leftToAllocate);
          packageDiscount.set(r.seller_id, (packageDiscount.get(r.seller_id) || 0) + share);
          leftToAllocate -= share;
        }
      } else {
        if (platform.discount_type === 'PERCENT') {
          amount = Math.floor((totalRemainingMerch * Number(platform.discount_value)) / 100);
          if (platform.max_discount_amount) amount = Math.min(amount, money(platform.max_discount_amount));
        } else {
          amount = money(platform.discount_value);
        }
        amount = Math.max(0, Math.min(amount, totalRemainingMerch));

        // Distribute proportionally by remaining merchandise subtotal (remainder on last eligible package)
        const eligible = remainingBySeller.filter((r) => r.remaining > 0);
        let allocated = 0;
        eligible.forEach((r, idx) => {
          const share =
            idx === eligible.length - 1
              ? Math.min(r.remaining, amount - allocated)
              : Math.min(r.remaining, Math.floor((amount * r.remaining) / totalRemainingMerch));
          allocated += share;
          packageDiscount.set(r.seller_id, (packageDiscount.get(r.seller_id) || 0) + share);
        });
      }

      applied.push({ voucher: platform, discount_amount: amount });
    }
  }

  const totalDiscount = applied.reduce((s, a) => s + a.discount_amount, 0);
  return { ok: errors.length === 0, errors, applied, totalDiscount, packageDiscount };
};

/* ------------------------------------------------------------------ */
/* Redis Tier-1 helpers                                                */
/* ------------------------------------------------------------------ */

const ensureVoucherKeys = async (vouchers) => {
  const keys = vouchers.map((v) => voucherRemKey(v.id));
  const vals = await redis.mget(keys);
  const pipeline = redis.pipeline();
  let missing = false;
  vals.forEach((val, idx) => {
    if (val === null) {
      const rem = Math.max(0, Number(vouchers[idx].usage_limit) - Number(vouchers[idx].used_count) - Number(vouchers[idx].reserved_count));
      pipeline.set(keys[idx], rem, 'NX');
      missing = true;
    }
  });
  if (missing) await pipeline.exec();
};

export const releaseVouchersRedis = async (orderId, voucherIds) => {
  if (!voucherIds || voucherIds.length === 0) return;
  try {
    const n = voucherIds.length;
    await redis.releaseVouchers(
      n * 2,
      ...voucherIds.map((id) => voucherLockKey(id, orderId)),
      ...voucherIds.map((id) => voucherRemKey(id)),
      String(n)
    );
  } catch (error) {
    console.warn(`[Voucher] Redis release failed for order ${orderId}: ${error.message}`);
  }
};

export const clearVoucherLocksRedis = async (orderId, voucherIds) => {
  if (!voucherIds || voucherIds.length === 0) return;
  try {
    await redis.del(...voucherIds.map((id) => voucherLockKey(id, orderId)));
  } catch {
    /* best effort */
  }
};

/* ------------------------------------------------------------------ */
/* Eligibility & Preview                                               */
/* ------------------------------------------------------------------ */

const checkVoucherEligibility = (voucher, userUsedCount, now = new Date()) => {
  if (!voucher.is_active) return `Code ${voucher.code} is no longer active.`;
  if (new Date(voucher.starts_at) > now) return `Code ${voucher.code} has not started yet.`;
  if (new Date(voucher.expires_at) <= now) return `Code ${voucher.code} has expired.`;
  if (Number(voucher.reserved_count) + Number(voucher.used_count) >= Number(voucher.usage_limit)) {
    return `Code ${voucher.code} has been fully claimed.`;
  }
  if (userUsedCount >= Number(voucher.per_user_limit)) {
    return `You have already used code ${voucher.code} the maximum number of times.`;
  }
  return null;
};

/** Validate and calculate discounts without reserving anything (used by `/checkout` preview). */
export const previewVouchers = async ({ userId, packages, voucherCodes }) => {
  const codes = normalizeVoucherCodes(voucherCodes);
  if (codes.length === 0) {
    return { ok: true, applied: [], errors: [], total_discount: 0, package_discounts: {} };
  }
  if (codes.length > MAX_VOUCHERS_PER_ORDER) {
    return { ok: false, applied: [], errors: [{ code: '', message: `At most ${MAX_VOUCHERS_PER_ORDER} vouchers per order.` }], total_discount: 0, package_discounts: {} };
  }

  const found = await query('SELECT * FROM vouchers WHERE code = ANY($1::varchar[])', [codes]);
  const byCode = new Map(found.rows.map((v) => [v.code, v]));

  const errors = [];
  const candidates = [];
  for (const code of codes) {
    if (!byCode.has(code)) errors.push({ code, message: `Voucher code "${code}" does not exist.` });
    else candidates.push(byCode.get(code));
  }

  const userCounts = new Map();
  if (candidates.length > 0 && userId) {
    const usedRes = await query(
      `SELECT voucher_id, COUNT(*)::int AS cnt FROM voucher_redemptions
       WHERE voucher_id = ANY($1::uuid[]) AND user_id = $2 AND status IN ('RESERVED', 'APPLIED')
       GROUP BY voucher_id`,
      [candidates.map((v) => v.id), userId]
    );
    usedRes.rows.forEach((r) => userCounts.set(r.voucher_id, r.cnt));
  }

  const eligible = [];
  for (const v of candidates) {
    const problem = checkVoucherEligibility(v, userCounts.get(v.id) || 0);
    if (problem) errors.push({ code: v.code, message: problem });
    else eligible.push(v);
  }

  const calc = calculateDiscounts({ packages, vouchers: eligible });
  const allErrors = [...errors, ...calc.errors];
  return {
    ok: allErrors.length === 0,
    errors: allErrors,
    total_discount: calc.totalDiscount,
    package_discounts: Object.fromEntries(calc.packageDiscount),
    applied: calc.applied.map((a) => ({
      id: a.voucher.id,
      code: a.voucher.code,
      title: a.voucher.title,
      scope: a.voucher.scope,
      seller_id: a.voucher.seller_id,
      discount_type: a.voucher.discount_type,
      discount_amount: a.discount_amount,
    })),
  };
};

/* ------------------------------------------------------------------ */
/* Saga lifecycle: Reserve -> Commit / Release                         */
/* ------------------------------------------------------------------ */

/**
 * Atomically claim vouchers for an order (Tier 1 Redis Lua + Tier 2 NeonDB FOR UPDATE).
 * Returns `{ ok: true, applied, totalDiscount, packageDiscount, voucherIds }` or `{ ok: false, statusCode, code, message }`.
 */
export const reserveVouchersForOrder = async ({ orderId, userId, packages, voucherCodes }) => {
  const codes = normalizeVoucherCodes(voucherCodes);
  if (codes.length === 0) {
    return { ok: true, applied: [], totalDiscount: 0, packageDiscount: new Map(), voucherIds: [] };
  }
  if (codes.length > MAX_VOUCHERS_PER_ORDER) {
    return { ok: false, statusCode: 400, code: 'VOUCHER_INVALID', message: `At most ${MAX_VOUCHERS_PER_ORDER} vouchers per order.` };
  }

  const initial = await query('SELECT * FROM vouchers WHERE code = ANY($1::varchar[]) ORDER BY id', [codes]);
  if (initial.rowCount !== codes.length) {
    const foundSet = new Set(initial.rows.map((v) => v.code));
    const missing = codes.find((c) => !foundSet.has(c));
    return { ok: false, statusCode: 400, code: 'VOUCHER_NOT_FOUND', message: `Voucher code "${missing}" does not exist.` };
  }
  const orderedVouchers = initial.rows;
  const voucherIds = orderedVouchers.map((v) => v.id);

  // ---- Tier 1: Redis Lua gate (stops flash-coupon floods before hitting NeonDB) ----
  let redisClaimed = false;
  try {
    await ensureVoucherKeys(orderedVouchers);
    const n = voucherIds.length;
    const res = await redis.claimVouchers(
      n * 2,
      ...voucherIds.map((id) => voucherLockKey(id, orderId)),
      ...voucherIds.map((id) => voucherRemKey(id)),
      String(n),
      String(VOUCHER_LOCK_TTL_SECONDS)
    );
    if (Number(res[0]) === 0) {
      const exhaustedId = String(res[1]).replace('voucher:rem:', '');
      const v = orderedVouchers.find((x) => x.id === exhaustedId);
      return {
        ok: false,
        statusCode: 409,
        code: 'VOUCHER_EXHAUSTED',
        message: `Voucher "${v?.code || 'selected'}" has run out of uses.`,
      };
    }
    if (Number(res[0]) === 1) redisClaimed = true;
  } catch (error) {
    console.warn(`[Voucher] Redis tier unavailable, falling back to NeonDB lock: ${error.message}`);
  }

  // ---- Tier 2: NeonDB transaction with deterministic FOR UPDATE lock ----
  try {
    const result = await withTransaction(async (client) => {
      const locked = await client.query('SELECT * FROM vouchers WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE', [voucherIds]);

      const usedRes = await client.query(
        `SELECT voucher_id, COUNT(*)::int AS cnt FROM voucher_redemptions
         WHERE voucher_id = ANY($1::uuid[]) AND user_id = $2 AND status IN ('RESERVED', 'APPLIED')
         GROUP BY voucher_id`,
        [voucherIds, userId]
      );
      const userCounts = new Map(usedRes.rows.map((r) => [r.voucher_id, r.cnt]));

      for (const v of locked.rows) {
        const problem = checkVoucherEligibility(v, userCounts.get(v.id) || 0);
        if (problem) {
          const exhausted = Number(v.reserved_count) + Number(v.used_count) >= Number(v.usage_limit);
          return {
            ok: false,
            statusCode: exhausted ? 409 : 400,
            code: exhausted ? 'VOUCHER_EXHAUSTED' : 'VOUCHER_INVALID',
            message: problem,
          };
        }
      }

      const calc = calculateDiscounts({ packages, vouchers: locked.rows });
      if (!calc.ok) {
        return { ok: false, statusCode: 400, code: 'VOUCHER_INVALID', message: calc.errors[0].message };
      }

      for (const item of calc.applied) {
        await client.query(
          'UPDATE vouchers SET reserved_count = reserved_count + 1 WHERE id = $1',
          [item.voucher.id]
        );
        await client.query(
          `INSERT INTO voucher_redemptions (voucher_id, order_id, user_id, discount_amount, status)
           VALUES ($1, $2, $3, $4, 'RESERVED')`,
          [item.voucher.id, orderId, userId, item.discount_amount]
        );
      }

      return { ok: true, ...calc, voucherIds: calc.applied.map((a) => a.voucher.id) };
    });

    if (!result.ok && redisClaimed) {
      await releaseVouchersRedis(orderId, voucherIds);
    }
    return result;
  } catch (error) {
    if (redisClaimed) await releaseVouchersRedis(orderId, voucherIds);
    throw error;
  }
};

/** Payment succeeded: turn RESERVED redemptions into APPLIED (inside order transaction). */
export const commitVouchersInTx = async (client, orderId) => {
  const redemptions = await client.query(
    `SELECT id, voucher_id FROM voucher_redemptions WHERE order_id = $1 AND status = 'RESERVED' FOR UPDATE`,
    [orderId]
  );
  if (redemptions.rowCount === 0) return [];

  const voucherIds = redemptions.rows.map((r) => r.voucher_id).sort();
  await client.query('SELECT id FROM vouchers WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE', [voucherIds]);
  await client.query(
    `UPDATE vouchers SET reserved_count = GREATEST(reserved_count - 1, 0), used_count = used_count + 1
     WHERE id = ANY($1::uuid[])`,
    [voucherIds]
  );
  await client.query(
    `UPDATE voucher_redemptions SET status = 'APPLIED', updated_at = NOW() WHERE order_id = $1 AND status = 'RESERVED'`,
    [orderId]
  );
  return voucherIds;
};

/** Payment failed / cancelled / expired: give RESERVED voucher uses back (inside order transaction). */
export const releaseVouchersInTx = async (client, orderId) => {
  const redemptions = await client.query(
    `SELECT id, voucher_id FROM voucher_redemptions WHERE order_id = $1 AND status = 'RESERVED' FOR UPDATE`,
    [orderId]
  );
  if (redemptions.rowCount === 0) return [];

  const voucherIds = redemptions.rows.map((r) => r.voucher_id).sort();
  await client.query('SELECT id FROM vouchers WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE', [voucherIds]);
  await client.query(
    `UPDATE vouchers SET reserved_count = GREATEST(reserved_count - 1, 0) WHERE id = ANY($1::uuid[])`,
    [voucherIds]
  );
  await client.query(
    `UPDATE voucher_redemptions SET status = 'RELEASED', updated_at = NOW() WHERE order_id = $1 AND status = 'RESERVED'`,
    [orderId]
  );
  return voucherIds;
};

/* ------------------------------------------------------------------ */
/* Public & Management Queries                                         */
/* ------------------------------------------------------------------ */

const serializeVoucher = (v) => ({
  id: v.id,
  code: v.code,
  title: v.title,
  scope: v.scope,
  seller_id: v.seller_id,
  seller_name: v.seller_name,
  discount_type: v.discount_type,
  discount_value: Number(v.discount_value),
  max_discount_amount: v.max_discount_amount ? Number(v.max_discount_amount) : null,
  min_order_amount: Number(v.min_order_amount),
  usage_limit: Number(v.usage_limit),
  reserved_count: Number(v.reserved_count),
  used_count: Number(v.used_count),
  remaining_uses: Math.max(0, Number(v.usage_limit) - Number(v.reserved_count) - Number(v.used_count)),
  per_user_limit: Number(v.per_user_limit),
  starts_at: v.starts_at,
  expires_at: v.expires_at,
  is_active: v.is_active,
  is_flash_coupon: v.is_flash_coupon,
});

export const listAvailableVouchers = async () => {
  const result = await query(
    `SELECT * FROM vouchers
     WHERE is_active = TRUE AND starts_at <= NOW() AND expires_at > NOW()
     ORDER BY is_flash_coupon DESC, scope ASC, created_at DESC`
  );
  return result.rows.map(serializeVoucher);
};

export const listManagedVouchers = async ({ userId, isAdmin }) => {
  const result = await query(
    isAdmin
      ? 'SELECT * FROM vouchers ORDER BY scope ASC, created_at DESC'
      : 'SELECT * FROM vouchers WHERE seller_id = $1 ORDER BY created_at DESC',
    isAdmin ? [] : [userId]
  );
  return result.rows.map(serializeVoucher);
};

export const createVoucher = async ({ user, body }) => {
  const isAdmin = user.role === 'admin';
  const code = typeof body?.code === 'string' ? body.code.trim().toUpperCase() : '';
  const title = typeof body?.title === 'string' ? body.title.trim() : '';
  const discountType = typeof body?.discount_type === 'string' ? body.discount_type.trim().toUpperCase() : '';
  const discountValue = Number(body?.discount_value);
  const maxDiscount = body?.max_discount_amount === '' || body?.max_discount_amount === null || body?.max_discount_amount === undefined
    ? null
    : Number(body.max_discount_amount);
  const minOrder = Number(body?.min_order_amount || 0);
  const usageLimit = Number(body?.usage_limit);
  const perUserLimit = Number(body?.per_user_limit || 1);
  const expiresInDays = Number(body?.expires_in_days || 30);

  const errors = {};
  if (!CODE_REGEX.test(code)) errors.code = 'Code must be 3-40 uppercase letters, digits, - or _.';
  if (title.length < 3 || title.length > 150) errors.title = 'Title must be 3-150 characters.';
  if (!['PERCENT', 'FIXED_AMOUNT', 'FREE_SHIPPING'].includes(discountType)) {
    errors.discount_type = 'Choose PERCENT, FIXED_AMOUNT or FREE_SHIPPING.';
  }
  if (!Number.isFinite(discountValue) || discountValue <= 0) errors.discount_value = 'Discount value must be > 0.';
  if (discountType === 'PERCENT' && (discountValue < 1 || discountValue > 90)) {
    errors.discount_value = 'Percent discount must be between 1 and 90.';
  }
  if (maxDiscount !== null && (!Number.isFinite(maxDiscount) || maxDiscount <= 0)) {
    errors.max_discount_amount = 'Max discount must be > 0.';
  }
  if (!Number.isFinite(minOrder) || minOrder < 0) errors.min_order_amount = 'Minimum order must be >= 0.';
  if (!Number.isInteger(usageLimit) || usageLimit < 1 || usageLimit > 100000) {
    errors.usage_limit = 'Usage limit must be a whole number (1-100,000).';
  }
  if (!Number.isInteger(perUserLimit) || perUserLimit < 1 || perUserLimit > 100) {
    errors.per_user_limit = 'Per-user limit must be 1-100.';
  }
  if (!Number.isFinite(expiresInDays) || expiresInDays < 1 || expiresInDays > 365) {
    errors.expires_in_days = 'Validity must be 1-365 days.';
  }

  if (Object.keys(errors).length > 0) return { errors };

  const scope = isAdmin && body?.scope !== 'SELLER' ? 'PLATFORM' : 'SELLER';
  const sellerId = scope === 'SELLER' ? user.userId : null;
  const sellerName = scope === 'SELLER' ? (typeof body?.seller_name === 'string' && body.seller_name.trim() ? body.seller_name.trim().slice(0, 150) : user.name || user.email) : null;

  try {
    const inserted = await query(
      `INSERT INTO vouchers
         (code, title, scope, seller_id, seller_name, discount_type, discount_value, max_discount_amount,
          min_order_amount, usage_limit, per_user_limit, is_flash_coupon, created_by, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW() + make_interval(days => $14::int))
       RETURNING *`,
      [
        code, title, scope, sellerId, sellerName, discountType, discountValue, maxDiscount,
        minOrder, usageLimit, perUserLimit, Boolean(body?.is_flash_coupon), user.userId, Math.round(expiresInDays),
      ]
    );
    const v = inserted.rows[0];
    redis.set(voucherRemKey(v.id), usageLimit).catch(() => {});
    return { voucher: serializeVoucher(v) };
  } catch (error) {
    if (error.code === '23505') return { errors: { code: `Voucher code "${code}" already exists.` } };
    throw error;
  }
};

export const toggleVoucher = async ({ id, userId, isAdmin }) => {
  const updated = await query(
    `UPDATE vouchers SET is_active = NOT is_active
     WHERE id = $1 ${isAdmin ? '' : 'AND seller_id = $2'}
     RETURNING *`,
    isAdmin ? [id] : [id, userId]
  );
  return updated.rowCount ? serializeVoucher(updated.rows[0]) : null;
};

/** Demo helper: reset a flash coupon to `remaining` uses left & clear previous demo redemptions so the simulator can be re-run. */
export const resetFlashVoucher = async ({ code = 'FLASH50', remaining = 1 }) => {
  const target = await query('SELECT * FROM vouchers WHERE code = $1 AND is_flash_coupon = TRUE', [code.trim().toUpperCase()]);
  if (target.rowCount === 0) return null;
  const v = target.rows[0];

  const updated = await withTransaction(async (client) => {
    await client.query(`UPDATE voucher_redemptions SET status = 'RELEASED', updated_at = NOW() WHERE voucher_id = $1`, [v.id]);
    const res = await client.query(
      `UPDATE vouchers SET usage_limit = $2, reserved_count = 0, used_count = 0, per_user_limit = 50, is_active = TRUE,
       expires_at = GREATEST(expires_at, NOW() + INTERVAL '30 days')
       WHERE id = $1 RETURNING *`,
      [v.id, remaining]
    );
    return res.rows[0];
  });

  await redis.set(voucherRemKey(updated.id), remaining).catch(() => {});
  return serializeVoucher(updated);
};
