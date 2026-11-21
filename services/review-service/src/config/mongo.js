import { MongoClient } from 'mongodb';
import dotenv from 'dotenv';

dotenv.config();

const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017';
const dbName = process.env.MONGODB_DB || 'amazon_clone';
const RETRY_MS = 10000;

const client = new MongoClient(uri, { serverSelectionTimeoutMS: 15000, maxPoolSize: 10 });
let db = null;

export class MongoUnavailableError extends Error {
  constructor() {
    super('MongoDB is not connected');
    this.name = 'MongoUnavailableError';
  }
}

const ensureIndexes = async (database) => {
  const reviews = database.collection('reviews');
  // One review per user per product (editable)
  await reviews.createIndex({ spu_id: 1, user_id: 1 }, { unique: true });
  await reviews.createIndex({ spu_id: 1, created_at: -1 });
  await reviews.createIndex({ spu_id: 1, helpful_count: -1, created_at: -1 });
  await reviews.createIndex({ spu_id: 1, rating: 1 });
  await database.collection('product_questions').createIndex({ spu_id: 1, upvote_count: -1, created_at: -1 });
  await database.collection('product_questions').createIndex({ spu_id: 1, created_at: -1 });

  // Local read-replica of delivered orders (populated by RabbitMQ `order.delivered` + gRPC backfill)
  const verified = database.collection('verified_purchases');
  await verified.createIndex({ user_id: 1, spu_id: 1, sku_id: 1 }, { unique: true });
  await verified.createIndex({ user_id: 1, spu_id: 1, delivered_at: -1 });
};

/** Connect and keep retrying in the background: the API answers 503 until MongoDB is up. */
export const startMongo = async () => {
  try {
    await client.connect();
    const database = client.db(dbName);
    await ensureIndexes(database);
    db = database;
    console.log(`[MongoDB] Connected to database "${dbName}".`);
  } catch (error) {
    console.warn(`[MongoDB] Connection failed: ${error.message}. Retrying in ${RETRY_MS / 1000}s...`);
    console.warn('[MongoDB] Please verify MONGODB_URI in services/review-service/.env (Atlas: allow your IP in Network Access).');
    setTimeout(startMongo, RETRY_MS).unref?.();
  }
};

export const testMongo = async () => {
  if (!db) return false;
  try {
    await db.command({ ping: 1 });
    return true;
  } catch {
    return false;
  }
};

export const collections = () => {
  if (!db) throw new MongoUnavailableError();
  return {
    reviews: db.collection('reviews'),
    ratingStats: db.collection('product_rating_stats'),
    questions: db.collection('product_questions'),
    verifiedPurchases: db.collection('verified_purchases'),
  };
};
