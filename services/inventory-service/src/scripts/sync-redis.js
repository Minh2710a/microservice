import { testRedisConnection, redis } from '../config/redis.js';
import { syncRedisFromDb } from '../services/inventory.service.js';
import { pool } from '../config/db.js';

/** Re-seed every Redis stock key from NeonDB (source of truth). Safe to run any time. */
const run = async () => {
  try {
    if (!(await testRedisConnection())) process.exit(1);
    const count = await syncRedisFromDb();
    console.log(`[sync-redis] ${count} SKU stock keys written to Redis.`);
  } catch (error) {
    console.error('[sync-redis] Failed:', error.message);
    process.exitCode = 1;
  } finally {
    redis.disconnect();
    await pool.end();
  }
};

run();
