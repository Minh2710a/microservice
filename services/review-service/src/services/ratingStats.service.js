import { collections } from '../config/mongo.js';
import { redis, statsKey } from '../config/redis.js';

const STAR_LEVELS = [5, 4, 3, 2, 1];
const CACHE_SECONDS = 600;

const round = (value, digits) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

/**
 * Turn the sums computed by MongoDB into the numbers the UI shows (pure function).
 *
 *   weighted_average = sum(rating × weight) / sum(weight)      (Verified Purchase weighs 1.5)
 *   percentage[k]    = count[k] / total × 100                   (for the 5★..1★ bars)
 */
export const buildStats = (spuId, agg) => {
  const total = agg?.total || 0;
  const distribution = {};
  const percentages = {};
  for (const star of STAR_LEVELS) {
    const count = agg?.[`c${star}`] || 0;
    distribution[star] = count;
    percentages[star] = total ? round((count / total) * 100, 1) : 0;
  }

  return {
    spu_id: spuId,
    total_reviews: total,
    verified_reviews: agg?.verified || 0,
    raw_average: total ? round(agg.sum / total, 2) : 0,
    weighted_average: agg?.weightSum ? round(agg.weightedSum / agg.weightSum, 2) : 0,
    distribution,
    percentages,
  };
};

const aggregate = async (spuId) => {
  const { reviews } = collections();
  const group = {
    _id: null,
    total: { $sum: 1 },
    verified: { $sum: { $cond: ['$verified_purchase', 1, 0] } },
    sum: { $sum: '$rating' },
    weightedSum: { $sum: { $multiply: ['$rating', '$weight'] } },
    weightSum: { $sum: '$weight' },
  };
  for (const star of STAR_LEVELS) {
    group[`c${star}`] = { $sum: { $cond: [{ $eq: ['$rating', star] }, 1, 0] } };
  }
  const [row] = await reviews.aggregate([{ $match: { spu_id: spuId } }, { $group: group }]).toArray();
  return row || null;
};

/** Recompute and persist a product's stats after any review change; drops the Redis cache. */
export const recomputeStats = async (spuId) => {
  const stats = buildStats(spuId, await aggregate(spuId));
  const { ratingStats } = collections();
  await ratingStats.updateOne(
    { _id: spuId },
    { $set: { ...stats, updated_at: new Date() } },
    { upsert: true }
  );
  try {
    await redis.del(statsKey(spuId));
  } catch (error) {
    console.warn(`[Stats] Could not drop cached stats of ${spuId}: ${error.message}`);
  }
  return stats;
};

/** Cache-aside read: Redis (10 min) -> product_rating_stats -> empty stats. */
export const getStats = async (spuId) => {
  try {
    const cached = await redis.get(statsKey(spuId));
    if (cached) return JSON.parse(cached);
  } catch (error) {
    console.warn(`[Stats] Redis cache read skipped: ${error.message}`);
  }

  const { ratingStats } = collections();
  const stored = await ratingStats.findOne({ _id: spuId });
  const stats = stored
    ? {
        spu_id: spuId,
        total_reviews: stored.total_reviews,
        verified_reviews: stored.verified_reviews,
        raw_average: stored.raw_average,
        weighted_average: stored.weighted_average,
        distribution: stored.distribution,
        percentages: stored.percentages,
      }
    : buildStats(spuId, null);

  try {
    await redis.set(statsKey(spuId), JSON.stringify(stats), 'EX', CACHE_SECONDS);
  } catch {
    /* cache is best effort */
  }
  return stats;
};
