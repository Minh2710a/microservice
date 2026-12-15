// dung trong search.service.js

// khoang gia, id phai giong ben frontend
export const PRICE_BUCKETS = [
  { id: 'under1m', label: 'Under 1M ₫', min: 0, max: 1000000 },
  { id: '1mto10m', label: '1M – 10M ₫', min: 1000000, max: 10000000 },
  { id: '10mto30m', label: '10M – 30M ₫', min: 10000000, max: 30000000 },
  { id: 'over30m', label: 'Over 30M ₫', min: 30000000, max: 1000000000000 },
];

// facet category, brand, ram (string) va price (number, chia khoang)
export const buildFacetOperator = () => {
  return {
    category: { type: 'string', path: 'category', numBuckets: 10 },
    brand: { type: 'string', path: 'brand', numBuckets: 30 },
    ram: { type: 'string', path: 'attributes.ram', numBuckets: 10 },
    price: {
      type: 'number',
      path: 'price',
      boundaries: [...PRICE_BUCKETS.map((b) => b.min), PRICE_BUCKETS[PRICE_BUCKETS.length - 1].max],
      default: 'other',
    },
  };
};

// doi { category: [], brand: [], ram: [], price: [id] } thanh compound.filter
// trong 1 nhom la OR, khac nhom la AND
export const buildFilterClauses = (filters) => {
  const clauses = [];

  if (filters.category && filters.category.length > 0) {
    clauses.push({ in: { path: 'category', value: filters.category } });
  }
  if (filters.brand && filters.brand.length > 0) {
    clauses.push({ in: { path: 'brand', value: filters.brand } });
  }
  if (filters.ram && filters.ram.length > 0) {
    clauses.push({ in: { path: 'attributes.ram', value: filters.ram } });
  }
  if (filters.price && filters.price.length > 0) {
    const ranges = PRICE_BUCKETS.filter((b) => filters.price.includes(b.id)).map((b) => ({
      range: { path: 'price', gte: b.min, lt: b.max },
    }));
    if (ranges.length > 0) {
      clauses.push({ compound: { should: ranges, minimumShouldMatch: 1 } });
    }
  }

  return clauses;
};

// doi ket qua $$SEARCH_META.facet sang dang frontend can
// { category: [{ value, count }], brand: [{ value, count }], ram: [...], price: [{ value, label, count }] }
export const formatFacets = (facet = {}) => {
  const toList = (f) => (f ? f.buckets.map((b) => ({ value: b._id, count: b.count })) : []);

  const price = [];
  if (facet.price) {
    for (const b of facet.price.buckets) {
      const bucket = PRICE_BUCKETS.find((p) => p.min === b._id);
      if (bucket && b.count > 0) price.push({ value: bucket.id, label: bucket.label, count: b.count });
    }
  }

  return {
    category: toList(facet.category),
    brand: toList(facet.brand),
    ram: toList(facet.ram),
    price,
  };
};
