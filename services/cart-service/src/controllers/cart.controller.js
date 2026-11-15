import * as cartService from '../services/cart.service.js';
import * as mergeService from '../services/merge.service.js';
import * as saveForLaterService from '../services/saveForLater.service.js';
import * as priceDriftService from '../services/priceDrift.service.js';

// chua lam xong nen tam tra 501
const notImplemented = (res) => {
  res.status(501).json({ success: false, message: 'Not implemented' });
};

// TODO: lay items -> check gia + ton kho -> tra ve { items, saved, alerts }
export const getCart = async (req, res, next) => {
  try {
    notImplemented(res);
  } catch (err) {
    next(err);
  }
};

export const addItem = async (req, res, next) => {
  try {
    notImplemented(res);
  } catch (err) {
    next(err);
  }
};

export const updateItemQty = async (req, res, next) => {
  try {
    notImplemented(res);
  } catch (err) {
    next(err);
  }
};

export const removeItem = async (req, res, next) => {
  try {
    notImplemented(res);
  } catch (err) {
    next(err);
  }
};

// TODO: gop gio guest vao gio user, xong xoa cookie guest
export const mergeGuestCart = async (req, res, next) => {
  try {
    notImplemented(res);
  } catch (err) {
    next(err);
  }
};

export const saveForLater = async (req, res, next) => {
  try {
    notImplemented(res);
  } catch (err) {
    next(err);
  }
};

export const moveToCart = async (req, res, next) => {
  try {
    notImplemented(res);
  } catch (err) {
    next(err);
  }
};

export const removeSavedItem = async (req, res, next) => {
  try {
    notImplemented(res);
  } catch (err) {
    next(err);
  }
};

export const acceptPriceChanges = async (req, res, next) => {
  try {
    notImplemented(res);
  } catch (err) {
    next(err);
  }
};
