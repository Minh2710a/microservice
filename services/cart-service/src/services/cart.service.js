import { redis } from '../config/redis.js';
import { cartKey, savedKey } from '../utils/cartKeys.js';

export const MAX_QTY = 99;

// owner = { type: 'guest' hoac 'user', id }
// moi lan ghi nho set lai TTL

export const ttlFor = (owner) => {
  if (owner.type === 'user') return Number(process.env.USER_CART_TTL_SECONDS) || 7776000; // 90 ngay
  return Number(process.env.GUEST_CART_TTL_SECONDS) || 2592000; // 30 ngay
};

// gia han ca cart va saved cung luc
export const touch = async (owner) => {
  const ttl = ttlFor(owner);
  await redis.multi().expire(cartKey(owner), ttl).expire(savedKey(owner), ttl).exec();
};

// doc 1 hash ra mang item, sap xep theo thoi gian them
export const readHash = async (key) => {
  const data = await redis.hgetall(key);
  const list = [];
  for (const sku in data) {
    try {
      list.push(JSON.parse(data[sku]));
    } catch (err) {
      // du lieu hong thi bo qua, khong cho no lam sap ca gio
      console.warn('[cart] bo qua item loi', key, sku);
    }
  }
  list.sort((a, b) => a.addedAt - b.addedAt);
  return list;
};

export const readOne = async (key, sku) => {
  const raw = await redis.hget(key, sku);
  return raw ? JSON.parse(raw) : null;
};

export const getItems = async (owner) => readHash(cartKey(owner));

// sku co roi thi cong them qty, chua co thi them moi
export const addItem = async (owner, item) => {
  const key = cartKey(owner);
  const old = await readOne(key, item.sku);

  let newItem;
  if (old) {
    // gia giu nguyen priceAtAdd cu, neu gia doi thi GET /cart se bao
    newItem = { ...old, qty: Math.min(old.qty + item.qty, MAX_QTY) };
  } else {
    newItem = { ...item, qty: Math.min(item.qty, MAX_QTY), addedAt: Date.now() };
  }

  await redis.hset(key, item.sku, JSON.stringify(newItem));
  await touch(owner);
  return newItem;
};

export const setQty = async (owner, sku, qty) => {
  const key = cartKey(owner);
  const item = await readOne(key, sku);
  if (!item) return null;

  item.qty = qty;
  await redis.hset(key, sku, JSON.stringify(item));
  await touch(owner);
  return item;
};

export const removeItem = async (owner, sku) => {
  await redis.hdel(cartKey(owner), sku);
};

export const clearCart = async (owner) => {
  await redis.del(cartKey(owner));
};

// cap nhat priceAtAdd cho nhieu item 1 luc (dung cho accept-price-changes)
export const updatePrices = async (owner, priceBySku) => {
  const key = cartKey(owner);
  const items = await readHash(key);
  const pipe = redis.multi();
  let changed = 0;

  for (const item of items) {
    const newPrice = priceBySku[item.sku];
    if (newPrice !== undefined && newPrice !== item.priceAtAdd) {
      item.priceAtAdd = newPrice;
      pipe.hset(key, item.sku, JSON.stringify(item));
      changed++;
    }
  }

  if (changed > 0) await pipe.exec();
  return changed;
};

