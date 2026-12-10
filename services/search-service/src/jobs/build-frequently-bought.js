// job tinh cac cap san pham hay mua chung
// lay tu lich su don hang, chua co order-service nen tam dung file data/sample-orders.json
// (moi don la 1 mang sku)
// ket qua luu vao collection product_affinity: { productId, related: [{ productId, score }] }
// chay: npm run build-fbt
import { readFileSync } from 'node:fs';
import { getDb, getProductsCollection } from '../config/mongo.js';

const orders = JSON.parse(readFileSync(new URL('../data/sample-orders.json', import.meta.url)));

try {
  // doi sku -> productId
  const col = await getProductsCollection();
  const products = await col.find({}, { projection: { sku: 1 } }).toArray();
  const idBySku = {};
  for (const p of products) idBySku[p.sku] = p._id.toString();

  // dem so lan 2 sp xuat hien chung 1 don
  // pairs[a][b] = so don co ca a va b
  const pairs = {};
  for (const skus of orders) {
    const ids = [...new Set(skus.map((s) => idBySku[s]).filter(Boolean))];
    for (const a of ids) {
      for (const b of ids) {
        if (a === b) continue;
        if (!pairs[a]) pairs[a] = {};
        pairs[a][b] = (pairs[a][b] || 0) + 1;
      }
    }
  }

  const ops = Object.keys(pairs).map((productId) => {
    const related = Object.entries(pairs[productId])
      .map(([id, score]) => ({ productId: id, score }))
      .sort((x, y) => y.score - x.score)
      .slice(0, 20);
    return {
      updateOne: {
        filter: { productId },
        update: { $set: { productId, related, updatedAt: new Date() } },
        upsert: true,
      },
    };
  });

  const db = await getDb();
  if (ops.length > 0) await db.collection('product_affinity').bulkWrite(ops);
  await db.collection('product_affinity').createIndex({ productId: 1 }, { unique: true });
  console.log(`Da tinh xong cho ${ops.length} san pham`);
  process.exit(0);
} catch (err) {
  console.error('Job loi:', err.message);
  process.exit(1);
}
