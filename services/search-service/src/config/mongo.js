import { MongoClient } from 'mongodb';
import dotenv from 'dotenv';

dotenv.config();

const uri = process.env.MONGODB_URI;
const dbName = process.env.MONGODB_DB || 'catalog';
const productsCollection = process.env.MONGODB_PRODUCTS_COLLECTION || 'products';

let client;

export const getDb = async () => {
  if (!client) {
    client = new MongoClient(uri);
    await client.connect();
  }
  return client.db(dbName);
};

export const getProductsCollection = async () => (await getDb()).collection(productsCollection);

export const testMongoConnection = async () => {
  try {
    const db = await getDb();
    await db.command({ ping: 1 });
    console.log('[MongoDB Atlas] Connected successfully.');
    return true;
  } catch (error) {
    console.warn(`[MongoDB Atlas] Connection check failed: ${error.message}`);
    console.warn('[MongoDB Atlas] Please verify MONGODB_URI in services/search-service/.env');
    return false;
  }
};
