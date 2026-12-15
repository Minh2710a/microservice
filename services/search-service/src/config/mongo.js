import { MongoClient } from 'mongodb';
import dotenv from 'dotenv';

dotenv.config();

const uri = process.env.MONGODB_URI;
const dbName = process.env.MONGODB_DB || 'catalog';
const productsCollection = process.env.MONGODB_PRODUCTS_COLLECTION || 'products';

let client = null;
let connectPromise = null;

export const getDb = async () => {
  if (!uri) {
    throw new Error('MONGODB_URI is not configured');
  }
  if (!client) {
    if (!connectPromise) {
      const nextClient = new MongoClient(uri, {
        serverSelectionTimeoutMS: 8000,
        connectTimeoutMS: 8000,
      });
      connectPromise = nextClient
        .connect()
        .then(() => {
          client = nextClient;
          return client;
        })
        .catch((err) => {
          connectPromise = null;
          nextClient.close().catch(() => {});
          throw err;
        });
    }
    await connectPromise;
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

export const closeMongo = async () => {
  if (client) {
    await client.close();
    client = null;
    connectPromise = null;
  }
};
