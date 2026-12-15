import { pool } from '../config/db.js';

const initDb = async () => {
  console.log('[Notification Migration] Starting database initialization...');

  try {
    try {
      await pool.query(`CREATE EXTENSION IF NOT EXISTS "pgcrypto";`);
    } catch (extErr) {
      console.warn('[Notification Migration] Skipping CREATE EXTENSION pgcrypto:', extErr.message);
    }

    await pool.query(`
      CREATE TABLE IF NOT EXISTS notifications (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL,
        type VARCHAR(40) NOT NULL,
        title VARCHAR(200) NOT NULL,
        body TEXT NOT NULL,
        link VARCHAR(255),
        is_read BOOLEAN NOT NULL DEFAULT FALSE,
        dedupe_key VARCHAR(160),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_id, created_at DESC);
      CREATE UNIQUE INDEX IF NOT EXISTS uq_notifications_dedupe
        ON notifications (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL;
    `);
    console.log('[Notification Migration] "notifications" table ready');

    await pool.query(`
      CREATE TABLE IF NOT EXISTS stock_watches (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL,
        sku_id VARCHAR(64) NOT NULL,
        spu_id VARCHAR(64) NOT NULL,
        product_title VARCHAR(255) NOT NULL,
        variant_label VARCHAR(150),
        status VARCHAR(20) NOT NULL DEFAULT 'WAITING' CHECK (status IN ('WAITING', 'NOTIFIED')),
        notified_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (user_id, sku_id)
      );

      CREATE INDEX IF NOT EXISTS idx_stock_watches_sku ON stock_watches (sku_id) WHERE status = 'WAITING';
    `);
    console.log('[Notification Migration] "stock_watches" table ready');

    process.exit(0);
  } catch (error) {
    console.error('[Notification Migration Error]:', error.message);
    process.exit(1);
  }
};

initDb();
