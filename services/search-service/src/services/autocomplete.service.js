import { getProductsCollection } from '../config/mongo.js';
import { redis } from '../config/redis.js';

const INDEX = process.env.ATLAS_SEARCH_INDEX || 'products_search';
const CACHE_TTL = 60; // giay

// goi y khi dang go (frontend debounce 200ms)
// dung $search autocomplete tren field name, fuzzy, $limit 8
// cache prefix vao redis (autocomplete:<prefix>) TTL ngan
export const suggest = async (prefix) => {
  if (!prefix || prefix.length < 2) return [];

  const cacheKey = `autocomplete:${prefix}`;
  try {
    const cached = await redis.get(cacheKey);
    if (cached) return JSON.parse(cached);
  } catch (err) {
    // redis loi thi bo qua cache, van tim binh thuong
  }

  const col = await getProductsCollection();
  const docs = await col
    .aggregate([
      {
        $search: {
          index: INDEX,
          autocomplete: { query: prefix, path: 'name', fuzzy: { maxEdits: 1 } },
        },
      },
      { $limit: 8 },
      { $project: { _id: 0, name: 1 } },
    ])
    .toArray();

  const names = docs.map((d) => d.name);

  try {
    await redis.set(cacheKey, JSON.stringify(names), 'EX', CACHE_TTL);
  } catch (err) {
    // khong cache duoc cung khong sao
  }
  return names;
};
