import * as cartService from '../services/cart.service.js';
import * as mergeService from '../services/merge.service.js';
import * as saveForLaterService from '../services/saveForLater.service.js';
import * as priceDriftService from '../services/priceDrift.service.js';
import { savedKey } from '../utils/cartKeys.js';
import { GUEST_COOKIE, getGuestCookieOptions } from '../middleware/identity.middleware.js';

// api nao cung tra ve ca gio hang moi, frontend chi can set lai state
// { items, saved, alerts }
const buildCart = async (owner) => {
  const items = await cartService.getItems(owner);
  // saved khong check gia, hien tam gia luc them
  const saved = (await cartService.readHash(savedKey(owner))).map((s) => ({ ...s, price: s.priceAtAdd }));
  const checked = await priceDriftService.validateCart(items);
  return { items: checked.items, saved, alerts: checked.alerts };
};

const sendCart = async (req, res, status = 200) => {
  const cart = await buildCart(req.cartOwner);
  res.status(status).json({ success: true, ...cart });
};

// qty phai la so nguyen tu 1 toi 99
const parseQty = (value) => {
  const qty = Number(value);
  if (!Number.isInteger(qty) || qty < 1 || qty > cartService.MAX_QTY) return null;
  return qty;
};

const notFound = (res) => res.status(404).json({ success: false, message: 'Item not found' });

export const getCart = async (req, res, next) => {
  try {
    await sendCart(req, res);
  } catch (err) {
    next(err);
  }
};

// body: { productId, sku, qty, name?, price?, thumbnailUrl?, spuId? }
export const addItem = async (req, res, next) => {
  try {
    const { sku } = req.body;
    const productId = req.body.productId || req.body.spuId || sku;
    const qty = req.body.qty === undefined ? 1 : parseQty(req.body.qty);

    if (!sku) {
      return res.status(400).json({ success: false, message: 'sku is required' });
    }
    if (!qty) return res.status(400).json({ success: false, message: 'qty must be 1-99' });

    // ten va gia lay tu inventory-service (hoac catalog-service), khong tin gia client gui len
    const prices = await priceDriftService.fetchPrices([productId], [sku]);
    let name;
    let price;
    let thumbnailUrl = req.body.thumbnailUrl || '';
    let spuId = req.body.spuId || productId;

    if (prices && prices[sku]) {
      if (prices[sku].is_active === false) {
        return res.status(409).json({ success: false, message: 'Product is not available' });
      }
      name = prices[sku].name;
      price = prices[sku].price;
      thumbnailUrl = prices[sku].thumbnailUrl || thumbnailUrl;
      spuId = prices[sku].spuId || spuId;
    } else if (
      (process.env.NODE_ENV !== 'production' || process.env.ALLOW_CLIENT_ITEM_FALLBACK === 'true') &&
      req.body.name &&
      req.body.price !== undefined
    ) {
      // inventory/catalog-service chua chay: cho phep lay tam tu body khi dev hoac bat ALLOW_CLIENT_ITEM_FALLBACK
      name = req.body.name;
      price = Number(req.body.price);
    } else if (prices) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    } else {
      return res.status(503).json({ success: false, message: 'Inventory/Catalog service unavailable' });
    }

    await cartService.addItem(req.cartOwner, { productId, spuId, sku, name, thumbnailUrl, qty, priceAtAdd: price });
    await sendCart(req, res, 201);
  } catch (err) {
    next(err);
  }
};

export const updateItemQty = async (req, res, next) => {
  try {
    const qty = parseQty(req.body.qty);
    if (!qty) return res.status(400).json({ success: false, message: 'qty must be 1-99' });

    const item = await cartService.setQty(req.cartOwner, req.params.sku, qty);
    if (!item) return notFound(res);
    await sendCart(req, res);
  } catch (err) {
    next(err);
  }
};

export const removeItem = async (req, res, next) => {
  try {
    await cartService.removeItem(req.cartOwner, req.params.sku);
    await sendCart(req, res);
  } catch (err) {
    next(err);
  }
};

export const clearCart = async (req, res, next) => {
  try {
    await cartService.clearCart(req.cartOwner);
    await sendCart(req, res);
  } catch (err) {
    next(err);
  }
};

// gop gio guest vao gio user, xong xoa cookie guest
export const mergeGuestCart = async (req, res, next) => {
  try {
    if (req.guestId) {
      await mergeService.mergeGuestIntoUser(req.guestId, req.cartOwner.id);
      res.clearCookie(GUEST_COOKIE, getGuestCookieOptions());
    }
    await sendCart(req, res);
  } catch (err) {
    next(err);
  }
};

export const saveForLater = async (req, res, next) => {
  try {
    const ok = await saveForLaterService.saveItem(req.cartOwner, req.params.sku);
    if (!ok) return notFound(res);
    await sendCart(req, res);
  } catch (err) {
    next(err);
  }
};

export const moveToCart = async (req, res, next) => {
  try {
    const ok = await saveForLaterService.moveToCart(req.cartOwner, req.params.sku);
    if (!ok) return notFound(res);
    await sendCart(req, res);
  } catch (err) {
    next(err);
  }
};

export const removeSavedItem = async (req, res, next) => {
  try {
    await saveForLaterService.removeSaved(req.cartOwner, req.params.sku);
    await sendCart(req, res);
  } catch (err) {
    next(err);
  }
};

// cap nhat priceAtAdd theo gia moi nhat cua inventory/catalog
export const acceptPriceChanges = async (req, res, next) => {
  try {
    const items = await cartService.getItems(req.cartOwner);
    const prices = await priceDriftService.fetchPrices(
      items.map((i) => i.productId),
      items.map((i) => i.sku)
    );
    if (!prices) {
      return res.status(503).json({ success: false, message: 'Inventory/Catalog service unavailable' });
    }

    const priceBySku = {};
    for (const sku in prices) priceBySku[sku] = prices[sku].price;
    await cartService.updatePrices(req.cartOwner, priceBySku);
    await sendCart(req, res);
  } catch (err) {
    next(err);
  }
};
