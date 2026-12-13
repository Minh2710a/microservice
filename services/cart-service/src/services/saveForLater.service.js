import { redis } from '../config/redis.js';
import { cartKey, savedKey } from '../utils/cartKeys.js';
import { readOne, touch, MAX_QTY } from './cart.service.js';

// chuyen item qua lai giua cart:<owner> va saved:<owner>, khong xoa mat
// tra ve false neu khong tim thay sku

export const saveItem = async (owner, sku) => {
  const item = await readOne(cartKey(owner), sku);
  if (!item) return false;

  // hset + hdel chung 1 multi de khong bi mat item giua chung
  await redis
    .multi()
    .hset(savedKey(owner), sku, JSON.stringify(item))
    .hdel(cartKey(owner), sku)
    .exec();
  await touch(owner);
  return true;
};

export const moveToCart = async (owner, sku) => {
  const item = await readOne(savedKey(owner), sku);
  if (!item) return false;

  // trong gio da co sku nay thi cong qty vao
  const inCart = await readOne(cartKey(owner), sku);
  if (inCart) {
    item.qty = Math.min(inCart.qty + item.qty, MAX_QTY);
    item.addedAt = inCart.addedAt;
  }

  await redis
    .multi()
    .hset(cartKey(owner), sku, JSON.stringify(item))
    .hdel(savedKey(owner), sku)
    .exec();
  await touch(owner);
  return true;
};

export const removeSaved = async (owner, sku) => {
  await redis.hdel(savedKey(owner), sku);
};
