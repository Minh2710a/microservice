import { pool } from '../config/db.js';

const initDb = async () => {
  console.log('[Order Migration] Starting database initialization...');

  try {
    try {
      await pool.query(`CREATE EXTENSION IF NOT EXISTS "pgcrypto";`);
    } catch (extErr) {
      console.warn('[Order Migration] Skipping CREATE EXTENSION pgcrypto:', extErr.message);
    }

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
        payment_method VARCHAR(30) NOT NULL DEFAULT 'qr' CONSTRAINT orders_qr_method CHECK (payment_method = 'qr'),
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

    await pool.query(`
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_received_at TIMESTAMPTZ;
      DO $migration$
      BEGIN
        IF EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'orders'::regclass AND attname = 'demo_buyer_name' AND NOT attisdropped) THEN
          ALTER TABLE orders RENAME COLUMN demo_buyer_name TO buyer_name;
        END IF;
        IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'orders'::regclass AND conname = 'orders_payment_method_check') THEN
          ALTER TABLE orders DROP CONSTRAINT orders_payment_method_check;
          ALTER TABLE orders ALTER COLUMN payment_method SET DEFAULT 'qr';
          UPDATE orders SET payment_method = 'qr', payment_url = replace(payment_url, '/api/payments/demo/', '/api/payments/qr/')
            WHERE payment_method = 'mock' AND payment_session_id LIKE 'qr!_%' ESCAPE '!';
          -- Keep historical payment labels for reconciliation. Only QR is accepted at checkout.
          ALTER TABLE orders ADD CONSTRAINT orders_qr_method
            CHECK (payment_method IN ('qr', 'mock', 'stripe', 'vnpay', 'cod'));
        END IF;
      END $migration$;
      UPDATE orders SET payment_url = replace(payment_url, '/api/payments/qr/', '/amazon-clone/checkout/payment/')
        WHERE status = 'AWAITING_PAYMENT' AND payment_method = 'qr'
          AND payment_url LIKE '%/api/payments/qr/%';
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS buyer_name TEXT;
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_review_required BOOLEAN NOT NULL DEFAULT FALSE;
      CREATE INDEX IF NOT EXISTS idx_orders_payment_review
        ON orders (created_at) WHERE payment_review_required = TRUE;
    `);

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
        discount_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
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

    // Upgrade existing sub_orders table if it was created before Feature 7
    await pool.query(`
      ALTER TABLE sub_orders
      ADD COLUMN IF NOT EXISTS discount_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0);
    `);

    // Feature 7: Vouchers & Flash Coupons (platform-wide + per-seller, stackable)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS vouchers (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        code VARCHAR(40) UNIQUE NOT NULL,
        title VARCHAR(150) NOT NULL,
        scope VARCHAR(20) NOT NULL CHECK (scope IN ('PLATFORM', 'SELLER')),
        seller_id UUID,
        seller_name VARCHAR(150),
        discount_type VARCHAR(20) NOT NULL CHECK (discount_type IN ('PERCENT', 'FIXED_AMOUNT', 'FREE_SHIPPING')),
        discount_value NUMERIC(12, 2) NOT NULL CHECK (discount_value > 0),
        max_discount_amount NUMERIC(12, 2) CHECK (max_discount_amount IS NULL OR max_discount_amount > 0),
        min_order_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (min_order_amount >= 0),
        usage_limit INT NOT NULL CHECK (usage_limit > 0),
        reserved_count INT NOT NULL DEFAULT 0 CHECK (reserved_count >= 0),
        used_count INT NOT NULL DEFAULT 0 CHECK (used_count >= 0),
        per_user_limit INT NOT NULL DEFAULT 1 CHECK (per_user_limit > 0),
        starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMPTZ NOT NULL,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        is_flash_coupon BOOLEAN NOT NULL DEFAULT FALSE,
        created_by UUID,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CHECK (reserved_count + used_count <= usage_limit)
      );

      CREATE INDEX IF NOT EXISTS idx_vouchers_active ON vouchers (is_active, scope, expires_at);
      CREATE INDEX IF NOT EXISTS idx_vouchers_seller ON vouchers (seller_id) WHERE seller_id IS NOT NULL;

      CREATE TABLE IF NOT EXISTS voucher_redemptions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        voucher_id UUID NOT NULL REFERENCES vouchers(id) ON DELETE CASCADE,
        order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        user_id UUID NOT NULL,
        discount_amount NUMERIC(12, 2) NOT NULL CHECK (discount_amount >= 0),
        status VARCHAR(20) NOT NULL DEFAULT 'RESERVED'
          CHECK (status IN ('RESERVED', 'APPLIED', 'RELEASED')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (voucher_id, order_id)
      );

      CREATE INDEX IF NOT EXISTS idx_voucher_redemptions_user ON voucher_redemptions (voucher_id, user_id, status);
      CREATE INDEX IF NOT EXISTS idx_voucher_redemptions_order ON voucher_redemptions (order_id);
    `);
    console.log('[Order Migration] "vouchers" + "voucher_redemptions" tables ready');

    // Seed demo vouchers (matches the demo Apple seller UUID from inventory-service)
    const SELLER_APPLE = '00000000-0000-4000-8000-0000000000a1';
    const previousTitles = {
      WELCOME50K: 'Giảm 50.000đ đơn từ 200.000đ',
      FREESHIP: 'Miễn phí vận chuyển (tối đa 100.000đ)',
      FLASH50: 'Flash Coupon -50% (tối đa 500.000đ)',
      APPLE10: 'Apple Store giảm 10% (tối đa 1.000.000đ)',
    };
    const seedVouchers = [
      ['WELCOME50K', '50,000 VND off orders of 200,000 VND or more', 'PLATFORM', null, null, 'FIXED_AMOUNT', 50000, null, 200000, 500, 3, false],
      ['FREESHIP', 'Free shipping up to 100,000 VND', 'PLATFORM', null, null, 'FREE_SHIPPING', 100000, 100000, 0, 500, 5, false],
      ['FLASH50', '50% off up to 500,000 VND', 'PLATFORM', null, null, 'PERCENT', 50, 500000, 100000, 5, 1, true],
      ['APPLE10', '10% off at Apple Store up to 1,000,000 VND', 'SELLER', SELLER_APPLE, 'Apple Flagship Store', 'PERCENT', 10, 1000000, 5000000, 100, 2, false],
    ];
    for (const v of seedVouchers) {
      await pool.query(
        `INSERT INTO vouchers
           (code, title, scope, seller_id, seller_name, discount_type, discount_value,
            max_discount_amount, min_order_amount, usage_limit, per_user_limit, is_flash_coupon, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW() + INTERVAL '90 days')
         ON CONFLICT (code) DO UPDATE SET title = EXCLUDED.title WHERE vouchers.title = $13`,
        [...v, previousTitles[v[0]]]
      );
    }
    console.log(`[Order Migration] Seeded ${seedVouchers.length} demo vouchers (WELCOME50K, FREESHIP, FLASH50, APPLE10)`);

    // Feature 8: Returns, Refunds & A-to-Z Guarantee Disputes
    await pool.query(`
      CREATE TABLE IF NOT EXISTS return_requests (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        rma_code VARCHAR(32) UNIQUE NOT NULL,
        sub_order_id UUID NOT NULL REFERENCES sub_orders(id) ON DELETE CASCADE,
        parent_order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        user_id UUID NOT NULL,
        seller_id UUID NOT NULL,
        reason_code VARCHAR(40) NOT NULL
          CHECK (reason_code IN ('DAMAGED', 'WRONG_ITEM', 'NOT_AS_DESCRIBED', 'MISSING_PARTS', 'CHANGED_MIND')),
        description TEXT NOT NULL,
        evidence_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
        status VARCHAR(25) NOT NULL DEFAULT 'REQUESTED'
          CHECK (status IN ('REQUESTED', 'APPROVED', 'REJECTED', 'SHIPPED_BACK', 'RECEIVED', 'REFUNDED', 'DISPUTED', 'CLOSED_DENIED')),
        refund_amount NUMERIC(12, 2) NOT NULL CHECK (refund_amount >= 0),
        refund_status VARCHAR(25),
        refund_id VARCHAR(120),
        restock_items BOOLEAN NOT NULL DEFAULT FALSE,
        return_carrier VARCHAR(100),
        return_tracking_number VARCHAR(100),
        seller_note TEXT,
        dispute_reason TEXT,
        admin_note TEXT,
        resolved_by UUID,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE UNIQUE INDEX IF NOT EXISTS uq_returns_one_per_sub_order
        ON return_requests (sub_order_id);
      CREATE INDEX IF NOT EXISTS idx_returns_user ON return_requests (user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_returns_seller ON return_requests (seller_id, status, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_returns_disputed ON return_requests (status, created_at ASC) WHERE status = 'DISPUTED';
    `);
    console.log('[Order Migration] "return_requests" table ready');

    process.exit(0);
  } catch (error) {
    console.error('[Order Migration Error]:', error.message);
    process.exit(1);
  }
};

initDb();
