import { pool } from '../config/db.js';

const initDb = async () => {
  console.log('[Order Migration] Starting database initialization...');

  try {
    await pool.query(`CREATE EXTENSION IF NOT EXISTS "pgcrypto";`);

    // Parent orders: ONE payment = ONE parent order
    await pool.query(`
      CREATE TABLE IF NOT EXISTS orders (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        order_code VARCHAR(32) UNIQUE NOT NULL,
        user_id UUID NOT NULL,
        idempotency_key VARCHAR(100) NOT NULL,
        status VARCHAR(30) NOT NULL DEFAULT 'PENDING'
          CHECK (status IN (
            'PENDING', 'AWAITING_PAYMENT', 'PAID', 'PARTIALLY_SHIPPED', 'COMPLETED',
            'PAYMENT_FAILED', 'EXPIRED', 'OUT_OF_STOCK', 'CANCELLED'
          )),
        subtotal_amount NUMERIC(12, 2) NOT NULL CHECK (subtotal_amount >= 0),
        shipping_fee NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (shipping_fee >= 0),
        discount_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
        total_amount NUMERIC(12, 2) NOT NULL CHECK (total_amount >= 0),
        currency VARCHAR(10) NOT NULL DEFAULT 'VND',
        payment_method VARCHAR(30) NOT NULL DEFAULT 'mock'
          CHECK (payment_method IN ('mock', 'stripe', 'vnpay', 'cod')),
        payment_session_id VARCHAR(255),
        payment_url TEXT,
        reservation_id UUID,
        reservation_expires_at TIMESTAMPTZ,
        shipping_address JSONB NOT NULL,
        paid_at TIMESTAMPTZ,
        cancelled_at TIMESTAMPTZ,
        cancel_reason TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        -- Durable backstop of the Redis Idempotency-Key: the same user can never get two
        -- orders for one key, even if Redis lost its data.
        UNIQUE (user_id, idempotency_key)
      );

      CREATE INDEX IF NOT EXISTS idx_orders_user ON orders (user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_orders_status ON orders (status, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_orders_payment_session ON orders (payment_session_id);
      -- Used by the sweeper that expires unpaid orders
      CREATE INDEX IF NOT EXISTS idx_orders_awaiting_expiry
        ON orders (reservation_expires_at) WHERE status = 'AWAITING_PAYMENT';
    `);
    console.log('[Order Migration] "orders" table ready');

    // Sub-orders: the parent order automatically split per seller
    await pool.query(`
      CREATE TABLE IF NOT EXISTS sub_orders (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        sub_order_code VARCHAR(40) UNIQUE NOT NULL,
        parent_order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        user_id UUID NOT NULL,
        seller_id UUID NOT NULL,
        seller_name VARCHAR(150) NOT NULL,
        status VARCHAR(25) NOT NULL DEFAULT 'PENDING'
          CHECK (status IN (
            'PENDING', 'CONFIRMED', 'PACKING', 'SHIPPING', 'DELIVERED',
            'CANCELLED', 'PAYMENT_FAILED', 'EXPIRED'
          )),
        subtotal_amount NUMERIC(12, 2) NOT NULL CHECK (subtotal_amount >= 0),
        shipping_fee NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (shipping_fee >= 0),
        total_amount NUMERIC(12, 2) NOT NULL CHECK (total_amount >= 0),
        tracking_number VARCHAR(100),
        carrier VARCHAR(100),
        confirmed_at TIMESTAMPTZ,
        packing_at TIMESTAMPTZ,
        shipping_at TIMESTAMPTZ,
        delivered_at TIMESTAMPTZ,
        cancelled_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_sub_orders_parent ON sub_orders (parent_order_id);
      CREATE INDEX IF NOT EXISTS idx_sub_orders_seller ON sub_orders (seller_id, status, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_sub_orders_user_status ON sub_orders (user_id, status);
    `);
    console.log('[Order Migration] "sub_orders" table ready');

    await pool.query(`
      CREATE TABLE IF NOT EXISTS order_items (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        sub_order_id UUID NOT NULL REFERENCES sub_orders(id) ON DELETE CASCADE,
        parent_order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        spu_id VARCHAR(64) NOT NULL,
        sku_id VARCHAR(64) NOT NULL,
        seller_id UUID NOT NULL,
        product_title VARCHAR(255) NOT NULL,
        variant_label VARCHAR(150),
        thumbnail_url TEXT,
        unit_price NUMERIC(12, 2) NOT NULL CHECK (unit_price >= 0),
        quantity INT NOT NULL CHECK (quantity > 0),
        line_total NUMERIC(12, 2) NOT NULL CHECK (line_total >= 0)
      );

      CREATE INDEX IF NOT EXISTS idx_order_items_sub_order ON order_items (sub_order_id);
      CREATE INDEX IF NOT EXISTS idx_order_items_parent ON order_items (parent_order_id);
      CREATE INDEX IF NOT EXISTS idx_order_items_spu_sku ON order_items (spu_id, sku_id);
    `);
    console.log('[Order Migration] "order_items" table ready');

    // Audit trail for sub-order status changes
    await pool.query(`
      CREATE TABLE IF NOT EXISTS sub_order_status_history (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        sub_order_id UUID NOT NULL REFERENCES sub_orders(id) ON DELETE CASCADE,
        from_status VARCHAR(25),
        to_status VARCHAR(25) NOT NULL,
        actor_id UUID,
        actor_role VARCHAR(20) NOT NULL,
        tracking_number VARCHAR(100),
        carrier VARCHAR(100),
        note TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_sub_order_history
        ON sub_order_status_history (sub_order_id, created_at ASC);
    `);
    console.log('[Order Migration] "sub_order_status_history" table ready');

    // Saga execution log (what happened, step by step, including compensations)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS order_saga_logs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        step_name VARCHAR(50) NOT NULL,
        status VARCHAR(20) NOT NULL
          CHECK (status IN ('STARTED', 'SUCCEEDED', 'FAILED', 'COMPENSATED')),
        payload JSONB,
        error_message TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_saga_logs_order ON order_saga_logs (order_id, created_at ASC);
    `);
    console.log('[Order Migration] "order_saga_logs" table ready');

    process.exit(0);
  } catch (error) {
    console.error('[Order Migration Error]:', error.message);
    process.exit(1);
  }
};

initDb();
