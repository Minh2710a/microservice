import { redis } from '../config/redis.js';
import { cartKey } from '../utils/cartKeys.js';

// owner = { type: 'guest' hoac 'user', id }
// moi lan ghi nho set lai TTL

export const getItems = async (owner) => {
  throw new Error('TODO: HGETALL');
};

// sku co roi thi cong them qty, chua co thi them moi
export const addItem = async (owner, item) => {
  throw new Error('TODO: HSET');
};

export const setQty = async (owner, sku, qty) => {
  throw new Error('TODO: HSET');
};

export const removeItem = async (owner, sku) => {
  throw new Error('TODO: HDEL');
};

export const clearCart = async (owner) => {
  throw new Error('TODO: DEL');
};
