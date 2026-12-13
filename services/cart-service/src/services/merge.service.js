import { redis } from '../config/redis.js';
import { cartKey, savedKey } from '../utils/cartKeys.js';
import { readHash, touch, MAX_QTY } from './cart.service.js';

// gop gio guest vao gio user luc dang nhap
// sku trung thi cong qty, khong trung thi copy sang
// lam trong MULTI, xong xoa cart:guest:<id> va saved:guest:<id>
export const mergeGuestIntoUser = async (guestId, userId) => {
  const guest = { type: 'guest', id: guestId };
  const user = { type: 'user', id: userId };

  const guestCart = await readHash(cartKey(guest));
  const guestSaved = await readHash(savedKey(guest));

  // guest chua co gi thi thoi
  if (guestCart.length === 0 && guestSaved.length === 0) return 0;

  const userCart = await readHash(cartKey(user));
  const userSaved = await readHash(savedKey(user));

  const pipe = redis.multi();

  for (const item of guestCart) {
    const same = userCart.find((i) => i.sku === item.sku);
    const merged = same
      ? { ...same, qty: Math.min(same.qty + item.qty, MAX_QTY) }
      : item;
    pipe.hset(cartKey(user), item.sku, JSON.stringify(merged));
  }

  // saved thi chi copy cai nao user chua co
  for (const item of guestSaved) {
    const same = userSaved.find((i) => i.sku === item.sku);
    if (!same) pipe.hset(savedKey(user), item.sku, JSON.stringify(item));
  }

  pipe.del(cartKey(guest), savedKey(guest));
  await pipe.exec();
  await touch(user);

  return guestCart.length + guestSaved.length;
};
