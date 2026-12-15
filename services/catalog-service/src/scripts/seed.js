import { env } from '../config/env.js';
import { db, mongo, redis, connect, indexes } from '../config/db.js';
import { createCache } from '../services/cache.js';
// Idempotent demo insertion: never drops a collection or overwrites user changes.
export const demo = {
  root: '10000000-0000-4000-8000-000000000001', phones: '10000000-0000-4000-8000-000000000002',
  product: '20000000-0000-4000-8000-000000000001',
  sku1: '30000000-0000-4000-8000-000000000001', sku2: '30000000-0000-4000-8000-000000000002',
};
try {
  await connect(); await indexes();
  const rootPath = `,${demo.root},`;
  const phonePath = `${rootPath}${demo.phones},`;
  const documents = {
    categories: [
      { _id: demo.root, name: 'Electronics', parentId: null, path: rootPath, depth: 0, attributeDefinitions: [] },
      { _id: demo.phones, name: 'Smartphones', parentId: demo.root, path: phonePath, depth: 1,
        attributeDefinitions: [{ key: 'screen_size', type: 'number', unit: 'inch', required: true }, { key: 'chip', type: 'string', unit: '', required: true }] },
    ],
    products: [{ _id: demo.product, name: 'iPhone 16 Pro Max', brand: 'Apple', description: 'Demo product for variant selection and seller comparison.',
      categoryId: demo.phones, categoryPath: phonePath, status: 'active', media: [],
      specs: [{ key: 'screen_size', value: 6.9, unit: 'inch' }, { key: 'chip', value: 'A18 Pro', unit: '' }],
      variationAxes: [{ key: 'color', values: ['Natural Titanium','Black Titanium'] }, { key: 'storage', values: ['256GB','512GB'] }],
      createdAt: new Date(), updatedAt: new Date() }],
    skus: [
      { _id: demo.sku1, spuId: demo.product, barcode: 'DEMO-IP16-NAT-256', currency: env.CATALOG_CURRENCY,
        attributes: [{ key: 'color', value: 'Natural Titanium' }, { key: 'storage', value: '256GB' }],
        variantKey: JSON.stringify([{ key: 'color', value: 'Natural Titanium' }, { key: 'storage', value: '256GB' }]) },
      { _id: demo.sku2, spuId: demo.product, barcode: 'DEMO-IP16-BLK-512', currency: env.CATALOG_CURRENCY,
        attributes: [{ key: 'color', value: 'Black Titanium' }, { key: 'storage', value: '512GB' }],
        variantKey: JSON.stringify([{ key: 'color', value: 'Black Titanium' }, { key: 'storage', value: '512GB' }]) },
    ],
    sellers: [{ _id: 'demo-seller-a', name: 'Demo Electronics', reputation: 4.8, active: true }, { _id: 'demo-seller-b', name: 'Demo Mobile Store', reputation: 4.2, active: true }],
    offers: [
      { _id: 'demo-offer-1', skuId: demo.sku1, spuId: demo.product, sellerId: 'demo-seller-a', priceMinor: 119900, shippingMinor: 0, stock: 30, active: true, currency: env.CATALOG_CURRENCY },
      { _id: 'demo-offer-2', skuId: demo.sku1, spuId: demo.product, sellerId: 'demo-seller-b', priceMinor: 117900, shippingMinor: 2500, stock: 8, active: true, currency: env.CATALOG_CURRENCY },
      { _id: 'demo-offer-3', skuId: demo.sku2, spuId: demo.product, sellerId: 'demo-seller-a', priceMinor: 139900, shippingMinor: 0, stock: 5, active: true, currency: env.CATALOG_CURRENCY },
    ],
  };
  for (const [collection, docs] of Object.entries(documents)) {
    for (const doc of docs) await db.collection(collection).updateOne({ _id: doc._id }, { $setOnInsert: doc }, { upsert: true });
  }
  await createCache(redis).invalidate(demo.product);
  console.log(`Demo ready: http://localhost:3000/products/${demo.product}`);
} finally { await Promise.allSettled([mongo.close(), redis.quit()]); }
