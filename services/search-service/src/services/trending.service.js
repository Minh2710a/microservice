import { redis } from '../config/redis.js';

// sorted set, score = so lan tim keyword do
export const TRENDING_KEY = 'search:trending';

// chia bucket theo gio: search:trending:<so gio tu 1970>
// lay top thi cong cac bucket trong cua so (mac dinh 24h)
const HOUR = 3600;
const windowHours = () => Math.ceil((Number(process.env.TRENDING_WINDOW_SECONDS) || 86400) / HOUR);
const currentHour = () => Math.floor(Date.now() / 1000 / HOUR);
const bucketKey = (hour) => `${TRENDING_KEY}:${hour}`;

// ZINCRBY keyword vao bucket gio hien tai
export const track = async (keyword) => {
  if (!keyword || keyword.length < 2) return;

  const key = bucketKey(currentHour());
  await redis
    .multi()
    .zincrby(key, 1, keyword)
    .expire(key, (windowHours() + 1) * HOUR) // het cua so thi tu xoa
    .exec();
};

// ZUNIONSTORE cac bucket roi ZREVRANGE 0 limit-1 WITHSCORES
export const getTopTrending = async (limit = Number(process.env.TRENDING_TOP_N) || 10) => {
  const now = currentHour();
  const keys = [];
  for (let i = 0; i < windowHours(); i++) keys.push(bucketKey(now - i));

  // ket qua union cache lai 60s, khoi tinh lai moi request
  const unionKey = `${TRENDING_KEY}:top`;
  const exists = await redis.exists(unionKey);
  if (!exists) {
    await redis.zunionstore(unionKey, keys.length, ...keys);
    await redis.expire(unionKey, 60);
  }

  const raw = await redis.zrevrange(unionKey, 0, limit - 1, 'WITHSCORES');
  const list = [];
  for (let i = 0; i < raw.length; i += 2) {
    list.push({ keyword: raw[i], count: Number(raw[i + 1]) });
  }
  return list;
};
