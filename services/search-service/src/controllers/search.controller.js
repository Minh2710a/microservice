import * as searchService from '../services/search.service.js';
import * as autocompleteService from '../services/autocomplete.service.js';
import * as trendingService from '../services/trending.service.js';
import * as recommendationService from '../services/recommendation.service.js';
import { normalizeQuery, parsePagination, parseList } from '../utils/query.js';

// doc query -> searchWithFacets -> { products, facets, total }
// vd: /api/search?q=laptop&brand=Dell,Asus&ram=16GB&price=under20&page=1
export const searchProducts = async (req, res, next) => {
  try {
    const q = normalizeQuery(req.query.q);
    const { page, limit } = parsePagination(req.query);
    const filters = {
      category: parseList(req.query.category),
      brand: parseList(req.query.brand),
      ram: parseList(req.query.ram),
      price: parseList(req.query.price),
    };

    // dem trending, khong can await, loi thi chi log ra
    if (q) {
      trendingService.track(q).catch((err) => console.warn('[trending]', err.message));
    }

    const result = await searchService.searchWithFacets({ q, filters, page, limit });
    res.json({ success: true, page, limit, ...result });
  } catch (err) {
    next(err);
  }
};

export const autocomplete = async (req, res, next) => {
  try {
    const q = normalizeQuery(req.query.q);
    const suggestions = await autocompleteService.suggest(q);
    res.json({ success: true, suggestions });
  } catch (err) {
    next(err);
  }
};

export const getTrending = async (req, res, next) => {
  try {
    const trending = await trendingService.getTopTrending();
    res.json({ success: true, trending });
  } catch (err) {
    // redis chet thi chi mat trending, khong bao loi cho frontend
    console.warn('[trending]', err.message);
    res.json({ success: true, trending: [] });
  }
};

export const getFrequentlyBoughtTogether = async (req, res, next) => {
  try {
    const products = await recommendationService.getFrequentlyBoughtTogether(req.params.productId);
    res.json({ success: true, products });
  } catch (err) {
    next(err);
  }
};
