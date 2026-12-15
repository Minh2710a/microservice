import { pool } from '../config/db.js';

const initDb = async () => {
  console.log('[NeonDB Migration] Starting database initialization...');

  try {
    // Enable UUID generation extension if not available (PostgreSQL 13+ / Supabase already has gen_random_uuid)
    try {
      await pool.query(`CREATE EXTENSION IF NOT EXISTS "pgcrypto";`);
    } catch (extErr) {
      console.warn('[DB Migration] Skipping CREATE EXTENSION pgcrypto:', extErr.message);
    }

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

    // RBAC: roles are customer | seller | admin
    await pool.query(`
      ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
      ALTER TABLE users ADD CONSTRAINT users_role_check
        CHECK (role IN ('customer', 'seller', 'admin'));
    `);
    console.log('[NeonDB Migration] "users.role" restricted to: customer, seller, admin');

    // Address book (one user -> many addresses, exactly one default)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS addresses (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        label VARCHAR(20) NOT NULL DEFAULT 'home' CHECK (label IN ('home', 'company', 'other')),
        recipient_name VARCHAR(255) NOT NULL,
        phone VARCHAR(30) NOT NULL,
        address_line VARCHAR(255) NOT NULL,
        ward VARCHAR(100),
        district VARCHAR(100),
        city VARCHAR(100) NOT NULL,
        postal_code VARCHAR(20),
        country VARCHAR(100) NOT NULL DEFAULT 'Vietnam',
        is_default BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );

      CREATE INDEX IF NOT EXISTS idx_addresses_user ON addresses (user_id);
      -- At most one default address per user
      CREATE UNIQUE INDEX IF NOT EXISTS uq_addresses_one_default
        ON addresses (user_id) WHERE is_default;
    `);
    console.log('[NeonDB Migration] "addresses" table initialized successfully');

    // Seller applications (Customer -> Seller upgrade, reviewed by an admin)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS seller_applications (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        shop_name VARCHAR(150) NOT NULL,
        description TEXT NOT NULL,
        phone VARCHAR(30) NOT NULL,
        business_address VARCHAR(255) NOT NULL,
        tax_code VARCHAR(50),
        status VARCHAR(20) NOT NULL DEFAULT 'pending'
          CHECK (status IN ('pending', 'approved', 'rejected')),
        review_note TEXT,
        reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
        reviewed_at TIMESTAMP WITH TIME ZONE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );

      CREATE INDEX IF NOT EXISTS idx_seller_applications_user ON seller_applications (user_id);
      CREATE INDEX IF NOT EXISTS idx_seller_applications_status ON seller_applications (status, created_at);
      -- A user can only have one application waiting for review
      CREATE UNIQUE INDEX IF NOT EXISTS uq_seller_applications_one_pending
        ON seller_applications (user_id) WHERE status = 'pending';
    `);
    console.log('[NeonDB Migration] "seller_applications" table initialized successfully');

    process.exit(0);
  } catch (error) {
    console.error('[NeonDB Migration Error]:', error.message);
    process.exit(1);
  }
};

initDb();
