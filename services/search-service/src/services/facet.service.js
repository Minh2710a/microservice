// dung trong search.service.js

// khoang gia, id phai giong ben frontend
export const PRICE_BUCKETS = [
  { id: 'under20', label: 'Duoi 20tr', min: 0, max: 20000000 },
  { id: '20to30', label: '20tr - 30tr', min: 20000000, max: 30000000 },
  { id: 'over30', label: 'Tren 30tr', min: 30000000, max: 1000000000000 },
];

// facet brand, ram (string) va price (number, chia khoang)
export const buildFacetOperator = () => {
  return {
    brand: { type: 'string', path: 'brand', numBuckets: 20 },
    ram: { type: 'string', path: 'attributes.ram', numBuckets: 10 },
    price: {
      type: 'number',
      path: 'price',
      boundaries: [...PRICE_BUCKETS.map((b) => b.min), PRICE_BUCKETS[PRICE_BUCKETS.length - 1].max],
      default: 'other',
    },
  };
};

// doi { brand: [], ram: [], price: [id] } thanh compound.filter
// trong 1 nhom la OR, khac nhom la AND
export const buildFilterClauses = (filters) => {
  const clauses = [];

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
// { brand: [{ value, count }], ram: [...], price: [{ value, label, count }] }
export const formatFacets = (facet = {}) => {
  const toList = (f) => (f ? f.buckets.map((b) => ({ value: b._id, count: b.count })) : []);

  const price = [];
  if (facet.price) {
    for (const b of facet.price.buckets) {
      const bucket = PRICE_BUCKETS.find((p) => p.min === b._id);
      if (bucket && b.count > 0) price.push({ value: bucket.id, label: bucket.label, count: b.count });
    }
  }

  return { brand: toList(facet.brand), ram: toList(facet.ram), price };
};
