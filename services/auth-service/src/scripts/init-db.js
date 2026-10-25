import { pool } from '../config/db.js';

const initDb = async () => {
  console.log('[NeonDB Migration] Starting database initialization...');

  try {
    // Enable UUID generation extension if not available
    await pool.query(`CREATE EXTENSION IF NOT EXISTS "pgcrypto";`);

    // Create users table
    const createUsersTableQuery = `
      CREATE TABLE IF NOT EXISTS users (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        full_name VARCHAR(255) NOT NULL,
        email VARCHAR(255) UNIQUE NOT NULL,
        password_hash VARCHAR(255) NOT NULL,
        role VARCHAR(50) DEFAULT 'customer',
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );

      CREATE INDEX IF NOT EXISTS idx_users_email ON users (email);
    `;

    await pool.query(createUsersTableQuery);
    console.log('[NeonDB Migration] "users" table initialized successfully with schema:');
    console.log(' - id: UUID (PRIMARY KEY)');
    console.log(' - full_name: VARCHAR(255) NOT NULL');
    console.log(' - email: VARCHAR(255) UNIQUE NOT NULL');
    console.log(' - password_hash: VARCHAR(255) NOT NULL');
    console.log(' - role: VARCHAR(50) DEFAULT "customer"');
    console.log(' - created_at: TIMESTAMP WITH TIME ZONE');

    process.exit(0);
  } catch (error) {
    console.error('[NeonDB Migration Error]:', error.message);
    process.exit(1);
  }
};

initDb();
