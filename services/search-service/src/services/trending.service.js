import { redis } from '../config/redis.js';

// sorted set, score = so lan tim keyword do
export const TRENDING_KEY = 'search:trending';

// ZINCRBY keyword
// muon tinh theo 24h thi chia bucket theo gio (search:trending:<gio>) roi ZUNIONSTORE
export const track = async (keyword) => {
  throw new Error('TODO: chua lam track');
};

// ZREVRANGE 0 limit-1 WITHSCORES
export const getTopTrending = async (limit = Number(process.env.TRENDING_TOP_N) || 10) => {
  throw new Error('TODO: chua lam getTopTrending');
};
