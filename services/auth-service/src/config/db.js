import pkg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const { Pool } = pkg;

const poolConfig = process.env.DATABASE_URL
  ? {
      connectionString: process.env.DATABASE_URL,
      ssl: {
        rejectUnauthorized: false, // Required for NeonDB serverless connections
      },
      max: Number(process.env.PG_POOL_MAX) || 2,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 30000, // 30s for Neon serverless wake-up (cold-start)
    }
  : {
      host: process.env.PG_HOST || 'localhost',
      port: process.env.PG_PORT || 5432,
      database: process.env.PG_DATABASE || 'neondb',
      user: process.env.PG_USER || 'postgres',
      password: process.env.PG_PASSWORD || 'postgres',
      ssl: false,
    };

export const pool = new Pool(poolConfig);

pool.on('error', (err) => {
  console.error('[NeonDB Pool Error]: Unexpected error on idle client', err.message);
});

export const query = async (text, params) => {
  const start = Date.now();
  try {
    const res = await pool.query(text, params);
    const duration = Date.now() - start;
    if (process.env.NODE_ENV !== 'production') {
      console.log(`[NeonDB Query] executed in ${duration}ms:`, text.replace(/\s+/g, ' ').slice(0, 80));
    }
    return res;
  } catch (error) {
    console.error(`[NeonDB Query Error]: ${error.message} - Query: ${text}`);
    throw error;
  }
};

/**
 * Run `fn(client)` inside a single PostgreSQL transaction.
 * Commits when `fn` resolves, rolls back (and rethrows) when it throws.
 */
export const withTransaction = async (fn) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      console.error('[NeonDB Rollback Error]:', rollbackError.message);
    }
    throw error;
  } finally {
    client.release();
  }
};

export const testDbConnection = async () => {
  try {
    const res = await pool.query('SELECT NOW() as current_time, current_database() as db_name');
    console.log(`[NeonDB] Connected successfully to database: ${res.rows[0].db_name} at ${res.rows[0].current_time}`);
    return true;
  } catch (error) {
    console.warn(`[NeonDB] Connection failed: ${error.message}`);
    console.warn('[NeonDB] Please verify your DATABASE_URL in services/auth-service/.env');
    return false;
  }
};

export default {
  pool,
  query,
  withTransaction,
  testDbConnection,
};
