import { getProductsCollection } from '../config/mongo.js';
import { buildFacetOperator, buildFilterClauses, formatFacets } from './facet.service.js';

const INDEX = process.env.ATLAS_SEARCH_INDEX || 'products_search';

// chi lay may field frontend can
export const PRODUCT_PROJECTION = {
  _id: 0,
  productId: { $toString: '$_id' },
  sku: 1,
  spuId: 1,
  name: 1,
  title: 1,
  variantLabel: 1,
  brand: 1,
  category: 1,
  sellerName: 1,
  imageUrl: 1,
  availableStock: 1,
  isFlashSale: 1,
  ram: '$attributes.ram',
  price: 1,
};

// tim kiem full-text + fuzzy va lay facet trong 1 pipeline
// $search: compound.must text tren name, description, brand (fuzzy maxEdits 2), filter lay tu facet.service
// $facet: docs = skip/limit, meta = $$SEARCH_META (dem category / brand / ram / price)
// tra ve { products, facets, total }
export const searchWithFacets = async ({ q, filters = {}, page = 1, limit = 20 }) => {
  const must = [];
  if (q) {
    must.push({
      text: {
        query: q,
        path: ['name', 'description', 'brand'],
        fuzzy: { maxEdits: 2, prefixLength: 1 },
      },
    });
  } else {
    // khong go gi thi lay het
    must.push({ exists: { path: 'name' } });
  }

  const pipeline = [
    {
      $search: {
        index: INDEX,
        facet: {
          operator: { compound: { must, filter: buildFilterClauses(filters) } },
          facets: buildFacetOperator(),
        },
        count: { type: 'total' },
      },
    },
    {
      $facet: {
        docs: [{ $skip: (page - 1) * limit }, { $limit: limit }, { $project: PRODUCT_PROJECTION }],
        meta: [{ $replaceWith: '$$SEARCH_META' }, { $limit: 1 }],
      },
    },
  ];

  const col = await getProductsCollection();
  const [result] = await col.aggregate(pipeline).toArray();
  const meta = result.meta[0] || {};

  return {
    products: result.docs,
    facets: formatFacets(meta.facet),
    total: meta.count ? meta.count.total : 0,
  };
};
