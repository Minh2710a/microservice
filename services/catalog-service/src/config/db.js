import { MongoClient } from 'mongodb';
import Redis from 'ioredis';
import { env } from './env.js';
export const mongo = new MongoClient(env.MONGODB_URI, {
  serverSelectionTimeoutMS: 5000, maxPoolSize: 30, connectTimeoutMS: 5000,
});
export const db = mongo.db(env.MONGODB_DB);
export const redis = new Redis(env.UPSTASH_REDIS_URL, {
  lazyConnect: true, maxRetriesPerRequest: 1, connectTimeout: 3000,
  commandTimeout: 3000, enableOfflineQueue: false,
});
redis.on('error', () => console.warn('[catalog] Redis unavailable'));
export async function connect() {
  await mongo.connect();
  await redis.connect();
  await redis.ping();
}
export async function indexes() {
  await Promise.all([
    db.collection('categories').createIndex({ path: 1 }),
    db.collection('categories').createIndex({ parentId: 1, name: 1 }, { unique: true }),
    db.collection('products').createIndex({ categoryPath: 1, status: 1 }),
    db.collection('products').createIndex({ 'specs.key': 1, 'specs.value': 1 }),
    db.collection('products').createIndex({ name: 'text', brand: 'text' }),
    db.collection('skus').createIndex({ spuId: 1, variantKey: 1 }, { unique: true }),
    db.collection('skus').createIndex({ barcode: 1 }, { unique: true }),
    db.collection('offers').createIndex({ skuId: 1, sellerId: 1 }, { unique: true }),
    db.collection('offers').createIndex({ spuId: 1 }),
    db.collection('offers').createIndex({ sellerId: 1, spuId: 1 }),
    db.collection('uploads').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
  ]);
}
