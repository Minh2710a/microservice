// Upsert toan bo 44 san pham dong nhat (inventory-service + search-service) vao MongoDB
// chay: npm --prefix services/search-service run seed
import { readFileSync } from 'node:fs';
import { getProductsCollection } from '../config/mongo.js';

const products = JSON.parse(readFileSync(new URL('../data/sample-products.json', import.meta.url)));

try {
  const col = await getProductsCollection();
  const now = new Date();

  const ops = products.map((p) => ({
    updateOne: {
      filter: { sku: p.sku },
      update: {
        $set: { ...p, is_active: true, updatedAt: now },
        $setOnInsert: { createdAt: now },
      },
      upsert: true,
    },
  }));

  const res = await col.bulkWrite(ops);
  await col.createIndex({ sku: 1 }, { unique: true });
  console.log(
    `Da dong bo ${products.length} san pham (inserted: ${res.upsertedCount}, updated: ${res.modifiedCount})`
  );
  process.exit(0);
} catch (err) {
  console.error('Seed loi:', err.message);
  process.exit(1);
}
