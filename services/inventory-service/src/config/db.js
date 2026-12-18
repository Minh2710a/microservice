import pkg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const { Pool } = pkg;

const poolConfig = process.env.DATABASE_URL
  ? {
      connectionString: process.env.DATABASE_URL,
      ssl: {
        rejectUnauthorized: false, // Required for NeonDB / Supabase serverless connections
      },
      max: Number(process.env.PG_POOL_MAX) || 4,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 30000,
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isTransientPoolError = (err) =>
  err?.code === '53300' ||
  err?.code === 'XX000' ||
  /MaxClientsInSessionMode|max clients reached|too many clients|Connection terminated unexpectedly/i.test(err?.message || '');

const connectWithRetry = async (maxAttempts = 5) => {
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await pool.connect();
    } catch (error) {
      if (!isTransientPoolError(error) || attempt === maxAttempts) throw error;
      await sleep(120 * attempt + Math.floor(Math.random() * 120));
    }
  }
};

export const query = async (text, params) => {
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    try {
      return await pool.query(text, params);
    } catch (error) {
      if (isTransientPoolError(error) && attempt < 5) {
        await sleep(120 * attempt + Math.floor(Math.random() * 120));
        continue;
      }
      console.error(`[NeonDB Query Error]: ${error.message} - Query: ${text.replace(/\s+/g, ' ').slice(0, 120)}`);
      throw error;
    }
  }
};

/**
 * Run `fn(client)` inside a single PostgreSQL transaction.
 * Commits when `fn` resolves, rolls back (and rethrows) when it throws.
 */
export const withTransaction = async (fn) => {
  const client = await connectWithRetry();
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
    console.warn('[NeonDB] Please verify your DATABASE_URL in services/inventory-service/.env');
    return false;
  }
};
