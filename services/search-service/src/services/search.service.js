import { getProductsCollection } from '../config/mongo.js';

const INDEX = process.env.ATLAS_SEARCH_INDEX || 'products_search';

// tim kiem full-text + fuzzy va lay facet trong 1 pipeline
// $search: compound.must text tren name, description (fuzzy maxEdits 2), filter lay tu facet.service
// $facet: docs = skip/limit, meta = $$SEARCH_META (dem brand / ram / price)
// tra ve { products, facets, total }
export const searchWithFacets = async ({ q, filters = {}, page = 1, limit = 20 }) => {
  throw new Error('TODO: chua lam searchWithFacets');
};
