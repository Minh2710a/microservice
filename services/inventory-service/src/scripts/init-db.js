import { pool } from '../config/db.js';

// Demo sellers. They are fixed UUIDs so that the seed is repeatable. When catalog-service
// exists, the real seller ids simply replace these (no FK to auth-service by design:
// every microservice owns its data).
const SELLER_APPLE = '00000000-0000-4000-8000-0000000000a1';
const SELLER_ANKER = '00000000-0000-4000-8000-0000000000b1';
const SELLER_SONY = '00000000-0000-4000-8000-0000000000c1';
const SELLER_CHOCO = '00000000-0000-4000-8000-0000000000d1';
const SELLER_DRINK = '00000000-0000-4000-8000-0000000000e1';

const IMG = {
  iphone1: 'https://images.unsplash.com/photo-1695048133142-1a20484d2569?auto=format&fit=crop&w=640&q=80',
  iphone2: 'https://images.unsplash.com/photo-1592750475338-74b7b21085ab?auto=format&fit=crop&w=640&q=80',
  iphone3: 'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=640&q=80',
  macbook1: 'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?auto=format&fit=crop&w=640&q=80',
  macbook2: 'https://images.unsplash.com/photo-1611186871348-b1ce696e52c9?auto=format&fit=crop&w=640&q=80',
  ipad: 'https://images.unsplash.com/photo-1544244015-0df4b3ffc6b0?auto=format&fit=crop&w=640&q=80',
  airpods: 'https://images.unsplash.com/photo-1600294037681-c80b4cb5b434?auto=format&fit=crop&w=640&q=80',
  airpodsMax: 'https://images.unsplash.com/photo-1613040809024-b4ef7ba99bc3?auto=format&fit=crop&w=640&q=80',
  watch1: 'https://images.unsplash.com/photo-1434493789847-2f02dc6ca35d?auto=format&fit=crop&w=640&q=80',
  watch2: 'https://images.unsplash.com/photo-1546868871-7041f2a55e12?auto=format&fit=crop&w=640&q=80',
  macmini: 'https://images.unsplash.com/photo-1527443224154-c4a3942d3acf?auto=format&fit=crop&w=640&q=80',
  choco1: 'https://images.unsplash.com/photo-1511381939415-e44015466834?auto=format&fit=crop&w=640&q=80',
  choco2: 'https://images.unsplash.com/photo-1549007994-cb92caebd54b?auto=format&fit=crop&w=640&q=80',
  choco3: 'https://images.unsplash.com/photo-1481391319762-47dff72954d9?auto=format&fit=crop&w=640&q=80',
  choco4: 'https://images.unsplash.com/photo-1606312619070-d48b4c652a52?auto=format&fit=crop&w=640&q=80',
  choco5: 'https://images.unsplash.com/photo-1548907040-4baa42d10919?auto=format&fit=crop&w=640&q=80',
  drink1: 'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?auto=format&fit=crop&w=640&q=80',
  drink2: 'https://images.unsplash.com/photo-1515823064-d6e0c04616a7?auto=format&fit=crop&w=640&q=80',
  drink3: 'https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=640&q=80',
  drink4: 'https://images.unsplash.com/photo-1523362628745-0c100150b504?auto=format&fit=crop&w=640&q=80',
  drink5: 'https://images.unsplash.com/photo-1551024709-8f23befc6f87?auto=format&fit=crop&w=640&q=80',
  drink6: 'https://images.unsplash.com/photo-1556679343-c7306c1976bc?auto=format&fit=crop&w=640&q=80',
  powerbank: 'https://images.unsplash.com/photo-1609091839311-d5365f9ff1c5?auto=format&fit=crop&w=640&q=80',
  charger: 'https://images.unsplash.com/photo-1583863788434-e58a36330cf0?auto=format&fit=crop&w=640&q=80',
  sony1: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=640&q=80',
  sony2: 'https://images.unsplash.com/photo-1583394838336-acd977736f90?auto=format&fit=crop&w=640&q=80',
  mouse: 'https://images.unsplash.com/photo-1527864550417-7fd91fc51a46?auto=format&fit=crop&w=640&q=80',
  laptopDell1: 'https://images.unsplash.com/photo-1593642632823-8f785ba67e45?auto=format&fit=crop&w=640&q=80',
  laptopDell2: 'https://images.unsplash.com/photo-1588872657578-7efd1f1555ed?auto=format&fit=crop&w=640&q=80',
  laptopAsus: 'https://images.unsplash.com/photo-1496181133206-80ce9b88a853?auto=format&fit=crop&w=640&q=80',
  laptopLenovo: 'https://images.unsplash.com/photo-1541807084-5c52b6b3adef?auto=format&fit=crop&w=640&q=80',
  laptopHp: 'https://images.unsplash.com/photo-1525547719571-a2d4ac8945e2?auto=format&fit=crop&w=640&q=80',
  backpack: 'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=640&q=80',
};

const SEED_SKUS = [
  // ---- Apple (10 products, 11 SKUs) ----
  ['sku-ip16pm-titan-256', 'spu-iphone-16-promax', SELLER_APPLE, 'Apple Flagship Store', 'iPhone 16 Pro Max', 'Natural Titanium · 256GB', IMG.iphone1, 34990000, 25, 5, false],
  ['sku-ip16pm-black-512', 'spu-iphone-16-promax', SELLER_APPLE, 'Apple Flagship Store', 'iPhone 16 Pro Max', 'Black Titanium · 512GB', IMG.iphone2, 39990000, 10, 3, false],
  ['sku-ip16p-desert-256', 'spu-iphone-16-pro', SELLER_APPLE, 'Apple Flagship Store', 'iPhone 16 Pro', 'Desert Titanium · 256GB', IMG.iphone3, 29990000, 30, 5, false],
  ['sku-mbp14-m4-16', 'spu-macbook-pro-14-m4', SELLER_APPLE, 'Apple Flagship Store', 'MacBook Pro 14" M4', 'Space Black · 16GB / 512GB', IMG.macbook1, 41990000, 18, 4, false],
  ['sku-mba15-m3-16', 'spu-macbook-air-15-m3', SELLER_APPLE, 'Apple Flagship Store', 'MacBook Air 15" M3', 'Midnight · 16GB / 512GB', IMG.macbook2, 33490000, 22, 5, false],
  ['sku-ipad-pro-m4-13', 'spu-ipad-pro-m4', SELLER_APPLE, 'Apple Flagship Store', 'iPad Pro 13" M4', 'Space Black · 256GB Wi-Fi', IMG.ipad, 34490000, 20, 4, false],
  ['sku-airpods-pro2', 'spu-airpods-pro-2', SELLER_APPLE, 'Apple Flagship Store', 'AirPods Pro (2nd Gen)', 'USB-C MagSafe Case', IMG.airpods, 6090000, 45, 8, false],
  ['sku-airpods-max-usbc', 'spu-airpods-max', SELLER_APPLE, 'Apple Flagship Store', 'AirPods Max', 'Midnight · USB-C', IMG.airpodsMax, 13990000, 16, 4, false],
  ['sku-aw-ultra2-black', 'spu-apple-watch-ultra-2', SELLER_APPLE, 'Apple Flagship Store', 'Apple Watch Ultra 2', 'Black Titanium · 49mm', IMG.watch1, 22990000, 14, 3, false],
  ['sku-aw-s10-46', 'spu-apple-watch-s10', SELLER_APPLE, 'Apple Flagship Store', 'Apple Watch Series 10', 'Jet Black · 46mm GPS', IMG.watch2, 11490000, 28, 6, false],
  ['sku-mac-mini-m4', 'spu-mac-mini-m4', SELLER_APPLE, 'Apple Flagship Store', 'Mac mini M4', '16GB RAM · 256GB SSD', IMG.macmini, 14990000, 24, 5, false],

  // ---- Chocolate & Gourmet Food (10 products) ----
  ['sku-choco-lindt-85', 'spu-choco-lindt-85', SELLER_CHOCO, 'Artisan Chocolate House', 'Lindt Excellence 85% Cocoa', 'Dark Chocolate Bar · 100g', IMG.choco1, 135000, 120, 15, false],
  ['sku-choco-ferrero-24', 'spu-choco-ferrero-24', SELLER_CHOCO, 'Artisan Chocolate House', 'Ferrero Rocher T24', 'Hazelnut Gift Box · 24 pcs', IMG.choco2, 345000, 85, 10, false],
  ['sku-choco-godiva-gold', 'spu-choco-godiva-gold', SELLER_CHOCO, 'Artisan Chocolate House', 'Godiva Gold Ballotin', 'Assorted Belgian · 19 pcs', IMG.choco3, 980000, 40, 6, false],
  ['sku-choco-toblerone-360', 'spu-choco-toblerone-360', SELLER_CHOCO, 'Artisan Chocolate House', 'Toblerone Swiss Milk', 'Honey & Almond Nougat · 360g', IMG.choco4, 215000, 110, 15, false],
  ['sku-choco-royce-nama', 'spu-choco-royce-nama', SELLER_CHOCO, 'Artisan Chocolate House', 'Royce Nama Chocolate', 'Au Lait Fresh Box · 20 pcs', IMG.choco5, 360000, 50, 8, false],
  ['sku-choco-marou-70', 'spu-choco-marou-70', SELLER_CHOCO, 'Artisan Chocolate House', 'Marou Tien Giang 70%', 'Single-Origin Vietnam · 80g', IMG.choco1, 165000, 95, 12, false],
  ['sku-choco-ghirardelli', 'spu-choco-ghirardelli', SELLER_CHOCO, 'Artisan Chocolate House', 'Ghirardelli Intense Dark', 'Sea Salt Soiree · 100g', IMG.choco2, 155000, 90, 12, false],
  ['sku-choco-ritter-nut', 'spu-choco-ritter-nut', SELLER_CHOCO, 'Artisan Chocolate House', 'Ritter Sport Whole Hazelnuts', 'Milk Chocolate · 100g', IMG.choco3, 110000, 140, 20, false],
  ['sku-choco-milka-alpine', 'spu-choco-milka-alpine', SELLER_CHOCO, 'Artisan Chocolate House', 'Milka Alpine Milk', 'Creamy Bar · 100g', IMG.choco4, 85000, 160, 20, false],
  ['sku-choco-kitkat-matcha', 'spu-choco-kitkat-matcha', SELLER_CHOCO, 'Artisan Chocolate House', 'KitKat Uji Matcha Pack', 'Japanese Edition · 11 mini bars', IMG.choco5, 145000, 130, 15, false],

  // ---- Drinks & Beverages (10 products) ----
  ['sku-drink-coke-zero-6', 'spu-drink-coke-zero', SELLER_DRINK, 'Fresh Beverage Market', 'Coca-Cola Zero Sugar', '6-Pack Cans · 320ml', IMG.drink1, 72000, 200, 25, false],
  ['sku-drink-uji-matcha', 'spu-drink-uji-matcha', SELLER_DRINK, 'Fresh Beverage Market', 'Uji Ceremonial Matcha Latte', 'Ready-to-Drink · 6 Bottles', IMG.drink2, 240000, 75, 10, false],
  ['sku-drink-sbux-coldbrew', 'spu-drink-sbux-coldbrew', SELLER_DRINK, 'Fresh Beverage Market', 'Starbucks Cold Brew Concentrate', 'Signature Black · 946ml', IMG.drink3, 310000, 65, 10, false],
  ['sku-drink-perrier-6', 'spu-drink-perrier', SELLER_DRINK, 'Fresh Beverage Market', 'Perrier Sparkling Water', 'Glass Bottles · 6 x 330ml', IMG.drink4, 225000, 100, 15, false],
  ['sku-drink-redbull-4', 'spu-drink-redbull', SELLER_DRINK, 'Fresh Beverage Market', 'Red Bull Energy Drink', 'Original · 4-Pack 250ml', IMG.drink5, 118000, 180, 20, false],
  ['sku-drink-pocari-15', 'spu-drink-pocari', SELLER_DRINK, 'Fresh Beverage Market', 'Pocari Sweat Ion Supply', 'Value Pack · 3 x 1.5L', IMG.drink4, 129000, 150, 20, false],
  ['sku-drink-sanpellegrino', 'spu-drink-sanpellegrino', SELLER_DRINK, 'Fresh Beverage Market', 'San Pellegrino Aranciata', 'Italian Sparkling Orange · 6-Pack', IMG.drink5, 265000, 80, 12, false],
  ['sku-drink-oatly-barista', 'spu-drink-oatly-barista', SELLER_DRINK, 'Fresh Beverage Market', 'Oatly Barista Edition', 'Oat Milk · 1L Carton', IMG.drink3, 145000, 110, 15, false],
  ['sku-drink-evian-6', 'spu-drink-evian', SELLER_DRINK, 'Fresh Beverage Market', 'evian Natural Spring Water', 'French Alps · 6 x 500ml', IMG.drink4, 195000, 130, 15, false],
  ['sku-drink-lipton-peach', 'spu-drink-lipton-peach', SELLER_DRINK, 'Fresh Beverage Market', 'Lipton Peach Iced Tea', '6-Pack Bottles · 455ml', IMG.drink6, 89000, 190, 25, false],

  // ---- Electronics & Misc (5 products) ----
  ['sku-anker-737', 'spu-anker-737', SELLER_ANKER, 'Anker Official Store', 'Anker 737 Power Bank', '24.000mAh · 140W GaN', IMG.powerbank, 2490000, 60, 10, false],
  ['sku-anker-nano-20w', 'spu-anker-nano', SELLER_ANKER, 'Anker Official Store', 'Anker Nano Charger', '20W USB-C Compact', IMG.charger, 390000, 200, 20, false],
  ['sku-sony-xm5', 'spu-sony-wh1000xm5', SELLER_SONY, 'Sony Center', 'Sony WH-1000XM5', 'Platinum Silver · ANC', IMG.sony1, 8490000, 15, 5, false],
  ['sku-flash-headphone', 'spu-sony-wh-ch520', SELLER_SONY, 'Sony Center', 'Sony WH-CH520 (FLASH SALE -90%)', 'Ocean Blue', IMG.sony2, 299000, 1, 1, true],
  ['sku-logitech-mx3s', 'spu-logitech-mx3s', SELLER_ANKER, 'Anker Official Store', 'Logitech MX Master 3S', 'Graphite · Silent Wireless', IMG.mouse, 2390000, 40, 6, false],

  // ---- Laptops & Accessories (merged from search-service, 8 products) ----
  ['LAP-DELL-01', 'spu-dell-inspiron-15', SELLER_ANKER, 'Anker Official Store', 'Dell Inspiron 15', '8GB RAM · 15.6" Office Laptop', IMG.laptopDell1, 15990000, 25, 5, false],
  ['LAP-DELL-02', 'spu-dell-xps-13', SELLER_ANKER, 'Anker Official Store', 'Dell XPS 13', '16GB RAM · Ultrabook Premium', IMG.laptopDell2, 38990000, 12, 3, false],
  ['LAP-ASUS-01', 'spu-asus-vivobook-15', SELLER_ANKER, 'Anker Official Store', 'Asus Vivobook 15', '16GB RAM · 15.6" Study Laptop', IMG.laptopAsus, 17490000, 30, 5, false],
  ['LAP-LEN-01', 'spu-lenovo-thinkpad-e14', SELLER_ANKER, 'Anker Official Store', 'Lenovo ThinkPad E14', '8GB RAM · Business Durable', IMG.laptopLenovo, 21490000, 18, 4, false],
  ['LAP-HP-01', 'spu-hp-pavilion-14', SELLER_ANKER, 'Anker Official Store', 'HP Pavilion 14', '8GB RAM · Student Edition', IMG.laptopHp, 14490000, 35, 6, false],
  ['LAP-APL-01', 'spu-macbook-air-m3-13', SELLER_APPLE, 'Apple Flagship Store', 'MacBook Air M3', '16GB RAM · Apple M3 Chip', IMG.macbook2, 27990000, 20, 4, false],
  ['ACC-MOU-01', 'spu-logitech-m331', SELLER_ANKER, 'Anker Official Store', 'Chuot Logitech M331', 'Silent Wireless Mouse', IMG.mouse, 390000, 80, 12, false],
  ['ACC-BAG-01', 'spu-tomtoc-bag-15', SELLER_ANKER, 'Anker Official Store', 'Balo laptop 15.6 inch', 'Tomtoc Shockproof Backpack', IMG.backpack, 690000, 50, 10, false],
];

const initDb = async () => {
  console.log('[Inventory Migration] Starting database initialization...');

  try {
    try {
      await pool.query(`CREATE EXTENSION IF NOT EXISTS "pgcrypto";`);
    } catch (extErr) {
      console.warn('[Inventory Migration] Skipping CREATE EXTENSION pgcrypto:', extErr.message);
    }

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

    // Seed demo catalogue (fills missing thumbnails without overwriting seller-uploaded photos)
    for (const sku of SEED_SKUS) {
      await pool.query(
        `INSERT INTO inventory
           (sku_id, spu_id, seller_id, seller_name, product_title, variant_label, thumbnail_url,
            unit_price, available_stock, low_stock_threshold, is_flash_sale)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         ON CONFLICT (sku_id) DO UPDATE
           SET thumbnail_url = COALESCE(NULLIF(inventory.thumbnail_url, ''), EXCLUDED.thumbnail_url)`,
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
