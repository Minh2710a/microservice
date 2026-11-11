import * as searchService from '../services/search.service.js';
import * as autocompleteService from '../services/autocomplete.service.js';
import * as trendingService from '../services/trending.service.js';
import * as recommendationService from '../services/recommendation.service.js';

// chua lam xong nen tam tra 501
const notImplemented = (res) => {
  res.status(501).json({ success: false, message: 'Not implemented' });
};

// TODO: doc query (utils/query.js) -> searchWithFacets -> { products, facets, total }
// nho goi trendingService.track(q) nhung khong can await
export const searchProducts = async (req, res, next) => {
  try {
    notImplemented(res);
  } catch (err) {
    next(err);
  }
};

export const autocomplete = async (req, res, next) => {
  try {
    notImplemented(res);
  } catch (err) {
    next(err);
  }
};

export const getTrending = async (req, res, next) => {
  try {
    notImplemented(res);
  } catch (err) {
    next(err);
  }
};

export const getFrequentlyBoughtTogether = async (req, res, next) => {
  try {
    notImplemented(res);
  } catch (err) {
    next(err);
  }
};
