// them san pham mau vao collection products de test search
// collection nay la cua catalog-service, nen chi seed khi no dang trong
// chay: npm run seed
import { readFileSync } from 'node:fs';
import { getProductsCollection } from '../config/mongo.js';

const products = JSON.parse(readFileSync(new URL('../data/sample-products.json', import.meta.url)));

try {
  const col = await getProductsCollection();
  const count = await col.countDocuments();

  if (count > 0) {
    console.log(`products da co ${count} san pham, khong seed nua`);
  } else {
    const now = new Date();
    await col.insertMany(products.map((p) => ({ ...p, is_active: true, createdAt: now })));
    await col.createIndex({ sku: 1 }, { unique: true });
    console.log(`Da them ${products.length} san pham mau`);
  }
  process.exit(0);
} catch (err) {
  console.error('Seed loi:', err.message);
  process.exit(1);
}
