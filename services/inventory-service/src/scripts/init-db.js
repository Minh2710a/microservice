import { pool } from '../config/db.js';

// Demo sellers. They are fixed UUIDs so that the seed is repeatable. When catalog-service
// exists, the real seller ids simply replace these (no FK to auth-service by design:
// every microservice owns its data).
const SELLER_APPLE = '00000000-0000-4000-8000-0000000000a1';
const SELLER_ANKER = '00000000-0000-4000-8000-0000000000b1';
const SELLER_SONY = '00000000-0000-4000-8000-0000000000c1';

const SEED_SKUS = [
  // sku_id, spu_id, seller_id, seller_name, title, variant, price(VND), stock, threshold, flash
  ['sku-ip16pm-titan-256', 'spu-iphone-16-promax', SELLER_APPLE, 'Apple Flagship Store', 'iPhone 16 Pro Max', 'Titan Tự Nhiên - 256GB', 34990000, 25, 5, false],
  ['sku-ip16pm-black-512', 'spu-iphone-16-promax', SELLER_APPLE, 'Apple Flagship Store', 'iPhone 16 Pro Max', 'Titan Đen - 512GB', 39990000, 10, 3, false],
  ['sku-airpods-pro2', 'spu-airpods-pro-2', SELLER_APPLE, 'Apple Flagship Store', 'AirPods Pro (2nd generation)', 'USB-C', 6090000, 40, 8, false],
  ['sku-anker-737', 'spu-anker-737', SELLER_ANKER, 'Anker Official Store', 'Anker 737 Power Bank', '24.000mAh - 140W', 2490000, 60, 10, false],
  ['sku-anker-nano-20w', 'spu-anker-nano', SELLER_ANKER, 'Anker Official Store', 'Anker Nano Charger', '20W USB-C', 390000, 200, 20, false],
  ['sku-sony-xm5', 'spu-sony-wh1000xm5', SELLER_SONY, 'Sony Center', 'Sony WH-1000XM5', 'Bạc', 8490000, 15, 5, false],
  ['sku-flash-headphone', 'spu-sony-wh-ch520', SELLER_SONY, 'Sony Center', 'Sony WH-CH520 (FLASH SALE -90%)', 'Xanh', 299000, 1, 1, true],
];

const initDb = async () => {
  console.log('[Inventory Migration] Starting database initialization...');

  try {
    await pool.query(`CREATE EXTENSION IF NOT EXISTS "pgcrypto";`);

    // Main stock table. `version` powers optimistic locking.
    await pool.query(`
      CREATE TABLE IF NOT EXISTS inventory (
        sku_id VARCHAR(64) PRIMARY KEY,
        spu_id VARCHAR(64) NOT NULL,
        seller_id UUID NOT NULL,
        seller_name VARCHAR(150) NOT NULL,
        product_title VARCHAR(255) NOT NULL,
        variant_label VARCHAR(150),
        thumbnail_url TEXT,
        unit_price NUMERIC(12, 2) NOT NULL CHECK (unit_price >= 0),
        available_stock INT NOT NULL DEFAULT 0 CHECK (available_stock >= 0),
        reserved_stock INT NOT NULL DEFAULT 0 CHECK (reserved_stock >= 0),
        low_stock_threshold INT NOT NULL DEFAULT 10 CHECK (low_stock_threshold >= 0),
        version INT NOT NULL DEFAULT 1,
        is_flash_sale BOOLEAN NOT NULL DEFAULT FALSE,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_inventory_seller ON inventory (seller_id);
      CREATE INDEX IF NOT EXISTS idx_inventory_spu ON inventory (spu_id);
      CREATE INDEX IF NOT EXISTS idx_inventory_low_stock
        ON inventory (seller_id, available_stock, low_stock_threshold);
    `);
    console.log('[Inventory Migration] "inventory" table ready');

    // 15-minute holds
    await pool.query(`
      CREATE TABLE IF NOT EXISTS stock_reservations (
        id UUID PRIMARY KEY,
        order_id UUID NOT NULL UNIQUE,
        user_id UUID NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'RESERVED'
          CHECK (status IN ('RESERVED', 'COMMITTED', 'RELEASED', 'EXPIRED')),
        expires_at TIMESTAMPTZ NOT NULL,
        released_reason VARCHAR(100),
        committed_at TIMESTAMPTZ,
        released_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_reservations_expiry
        ON stock_reservations (expires_at) WHERE status = 'RESERVED';

      CREATE TABLE IF NOT EXISTS stock_reservation_items (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        reservation_id UUID NOT NULL REFERENCES stock_reservations(id) ON DELETE CASCADE,
        sku_id VARCHAR(64) NOT NULL REFERENCES inventory(sku_id),
        quantity INT NOT NULL CHECK (quantity > 0),
        unit_price NUMERIC(12, 2) NOT NULL,
        UNIQUE (reservation_id, sku_id)
      );
    `);
    console.log('[Inventory Migration] "stock_reservations" + "stock_reservation_items" tables ready');

    // Audit trail of every stock movement
    await pool.query(`
      CREATE TABLE IF NOT EXISTS inventory_ledger (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        sku_id VARCHAR(64) NOT NULL REFERENCES inventory(sku_id),
        order_id UUID,
        change_type VARCHAR(30) NOT NULL
          CHECK (change_type IN ('RESERVE', 'COMMIT', 'RELEASE', 'EXPIRE', 'RESTOCK', 'ADJUST')),
        quantity_delta INT NOT NULL,
        available_after INT NOT NULL,
        reserved_after INT NOT NULL,
        note TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_ledger_sku ON inventory_ledger (sku_id, created_at DESC);
    `);
    console.log('[Inventory Migration] "inventory_ledger" table ready');

    // Seed demo catalogue (never touches rows that already exist)
    for (const sku of SEED_SKUS) {
      await pool.query(
        `INSERT INTO inventory
           (sku_id, spu_id, seller_id, seller_name, product_title, variant_label,
            unit_price, available_stock, low_stock_threshold, is_flash_sale)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (sku_id) DO NOTHING`,
        sku
      );
    }
    console.log(`[Inventory Migration] Seeded ${SEED_SKUS.length} demo SKUs from 3 sellers`);

    process.exit(0);
  } catch (error) {
    console.error('[Inventory Migration Error]:', error.message);
    process.exit(1);
  }
};

initDb();
