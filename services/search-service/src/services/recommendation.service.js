import { ObjectId } from 'mongodb';
import { getDb, getProductsCollection } from '../config/mongo.js';
import { PRODUCT_PROJECTION } from './search.service.js';

// "Frequently bought together"
// doc du lieu da tinh san trong product_affinity (do job build-frequently-bought tao ra)
// vd mua may anh -> goi y the nho, tui may anh
export const getFrequentlyBoughtTogether = async (productId, limit = 6) => {
  const db = await getDb();
  const doc = await db.collection('product_affinity').findOne({ productId });
  if (!doc || !doc.related || doc.related.length === 0) return [];

  // related da sap xep theo score giam dan luc chay job
  const ids = doc.related
    .slice(0, limit)
    .map((r) => r.productId)
    .filter((id) => ObjectId.isValid(id))
    .map((id) => new ObjectId(id));

  const col = await getProductsCollection();
  const products = await col
    .find({ _id: { $in: ids } })
    .project(PRODUCT_PROJECTION)
    .toArray();

  // $in khong giu thu tu nen sap xep lai theo score
  const order = ids.map((id) => id.toString());
  products.sort((a, b) => order.indexOf(a.productId) - order.indexOf(b.productId));
  return products;
};
