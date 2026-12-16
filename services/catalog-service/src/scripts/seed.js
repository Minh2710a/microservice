import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { env } from '../config/env.js';
import { db, mongo, redis, connect, indexes } from '../config/db.js';
import { createCache } from '../services/cache.js';

// Deterministic UUID helper so every category / SPU / SKU passes z.string().uuid()
const makeUuid = (prefix, index) => `${prefix}-0000-4000-8000-${String(index).padStart(12, '0')}`;

const CAT = {
  electronics: makeUuid('10000000', 1),
  phones: makeUuid('10000000', 2),
  laptops: makeUuid('10000000', 3),
  audio: makeUuid('10000000', 4),
  gourmet: makeUuid('10000000', 5),
  chocolate: makeUuid('10000000', 6),
  drinks: makeUuid('10000000', 7),
  tablets: makeUuid('10000000', 8),
  accessories: makeUuid('10000000', 9),
};

const SELLER_APPLE = '00000000-0000-4000-8000-0000000000a1';
const SELLER_ANKER = '00000000-0000-4000-8000-0000000000b1';
const SELLER_SONY = '00000000-0000-4000-8000-0000000000c1';
const SELLER_CHOCO = '00000000-0000-4000-8000-0000000000d1';
const SELLER_DRINK = '00000000-0000-4000-8000-0000000000e1';
const SELLER_PARTNER = 'demo-seller-partner';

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

const isVnd = env.CATALOG_CURRENCY === 'VND';
const toPrice = (vnd) => (isVnd ? vnd : Math.max(100, Math.round((vnd / 25000) * 100)));
const toShip = (vnd) => (isVnd ? vnd : Math.round((vnd / 25000) * 100));

// All 44 Home/Inventory SKUs grouped into 43 SPUs (iPhone 16 Pro Max has 2 SKU variants)
const CATALOG_ITEMS = [
  // ---- Smartphones (2 SPUs, 3 SKUs) ----
  {
    spuKey: 'spu-iphone-16-promax',
    name: 'iPhone 16 Pro Max',
    brand: 'Apple',
    cat: 'phones',
    description: 'Flagship Titanium smartphone with A18 Pro chip and 6.9-inch Super Retina XDR display.',
    specs: [{ key: 'screen_size', value: 6.9, unit: 'inch' }, { key: 'chip', value: 'A18 Pro', unit: '' }],
    media: [IMG.iphone1, IMG.iphone2],
    variants: [
      { sku: 'sku-ip16pm-titan-256', label: 'Natural Titanium · 256GB', seller: SELLER_APPLE, price: 34990000, stock: 25 },
      { sku: 'sku-ip16pm-black-512', label: 'Black Titanium · 512GB', seller: SELLER_APPLE, price: 39990000, stock: 10 },
    ],
  },
  {
    spuKey: 'spu-iphone-16-pro',
    name: 'iPhone 16 Pro',
    brand: 'Apple',
    cat: 'phones',
    description: 'Compact pro iPhone with A18 Pro chip and 6.3-inch ProMotion display.',
    specs: [{ key: 'screen_size', value: 6.3, unit: 'inch' }, { key: 'chip', value: 'A18 Pro', unit: '' }],
    media: [IMG.iphone3],
    variants: [{ sku: 'sku-ip16p-desert-256', label: 'Desert Titanium · 256GB', seller: SELLER_APPLE, price: 29990000, stock: 30 }],
  },

  // ---- Laptops (8 SPUs, 8 SKUs) ----
  {
    spuKey: 'spu-macbook-pro-14-m4',
    name: 'MacBook Pro 14" M4',
    brand: 'Apple',
    cat: 'laptops',
    description: 'Apple M4 silicon with Liquid Retina XDR display and 16GB unified memory.',
    specs: [{ key: 'ram', value: 16, unit: 'GB' }, { key: 'screen_size', value: 14.2, unit: 'inch' }],
    media: [IMG.macbook1],
    variants: [{ sku: 'sku-mbp14-m4-16', label: 'Space Black · 16GB / 512GB', seller: SELLER_APPLE, price: 41990000, stock: 18 }],
  },
  {
    spuKey: 'spu-macbook-air-15-m3',
    name: 'MacBook Air 15" M3',
    brand: 'Apple',
    cat: 'laptops',
    description: 'Ultra-thin 15-inch MacBook Air powered by Apple M3 chip.',
    specs: [{ key: 'ram', value: 16, unit: 'GB' }, { key: 'screen_size', value: 15.3, unit: 'inch' }],
    media: [IMG.macbook2],
    variants: [{ sku: 'sku-mba15-m3-16', label: 'Midnight · 16GB / 512GB', seller: SELLER_APPLE, price: 33490000, stock: 22 }],
  },
  {
    spuKey: 'spu-macbook-air-m3-13',
    name: 'MacBook Air M3',
    brand: 'Apple',
    cat: 'laptops',
    description: 'Laptop Apple MacBook Air 13-inch chip M3, 16GB RAM.',
    specs: [{ key: 'ram', value: 16, unit: 'GB' }, { key: 'screen_size', value: 13.6, unit: 'inch' }],
    media: [IMG.macbook2],
    variants: [{ sku: 'LAP-APL-01', label: '16GB RAM · Apple M3 Chip', seller: SELLER_APPLE, price: 27990000, stock: 20 }],
  },
  {
    spuKey: 'spu-dell-inspiron-15',
    name: 'Dell Inspiron 15',
    brand: 'Dell',
    cat: 'laptops',
    description: 'Reliable 15.6-inch office laptop for everyday productivity.',
    specs: [{ key: 'ram', value: 8, unit: 'GB' }, { key: 'screen_size', value: 15.6, unit: 'inch' }],
    media: [IMG.laptopDell1],
    variants: [{ sku: 'LAP-DELL-01', label: '8GB RAM · 15.6" Office Laptop', seller: SELLER_ANKER, price: 15990000, stock: 25 }],
  },
  {
    spuKey: 'spu-dell-xps-13',
    name: 'Dell XPS 13',
    brand: 'Dell',
    cat: 'laptops',
    description: 'Ultra-thin premium business ultrabook with 16GB RAM.',
    specs: [{ key: 'ram', value: 16, unit: 'GB' }, { key: 'screen_size', value: 13.4, unit: 'inch' }],
    media: [IMG.laptopDell2],
    variants: [{ sku: 'LAP-DELL-02', label: '16GB RAM · Ultrabook Premium', seller: SELLER_ANKER, price: 38990000, stock: 12 }],
  },
  {
    spuKey: 'spu-asus-vivobook-15',
    name: 'Asus Vivobook 15',
    brand: 'Asus',
    cat: 'laptops',
    description: 'Lightweight 15.6-inch study and work laptop with 16GB RAM.',
    specs: [{ key: 'ram', value: 16, unit: 'GB' }, { key: 'screen_size', value: 15.6, unit: 'inch' }],
    media: [IMG.laptopAsus],
    variants: [{ sku: 'LAP-ASUS-01', label: '16GB RAM · 15.6" Study Laptop', seller: SELLER_ANKER, price: 17490000, stock: 30 }],
  },
  {
    spuKey: 'spu-lenovo-thinkpad-e14',
    name: 'Lenovo ThinkPad E14',
    brand: 'Lenovo',
    cat: 'laptops',
    description: 'Durable business laptop with classic ThinkPad keyboard.',
    specs: [{ key: 'ram', value: 8, unit: 'GB' }, { key: 'screen_size', value: 14, unit: 'inch' }],
    media: [IMG.laptopLenovo],
    variants: [{ sku: 'LAP-LEN-01', label: '8GB RAM · Business Durable', seller: SELLER_ANKER, price: 21490000, stock: 18 }],
  },
  {
    spuKey: 'spu-hp-pavilion-14',
    name: 'HP Pavilion 14',
    brand: 'HP',
    cat: 'laptops',
    description: 'Compact 14-inch student edition laptop.',
    specs: [{ key: 'ram', value: 8, unit: 'GB' }, { key: 'screen_size', value: 14, unit: 'inch' }],
    media: [IMG.laptopHp],
    variants: [{ sku: 'LAP-HP-01', label: '8GB RAM · Student Edition', seller: SELLER_ANKER, price: 14490000, stock: 35 }],
  },

  // ---- Tablets & Desktops (2 SPUs) ----
  {
    spuKey: 'spu-ipad-pro-m4',
    name: 'iPad Pro 13" M4',
    brand: 'Apple',
    cat: 'tablets',
    description: 'Ultra Retina XDR OLED 13-inch tablet powered by Apple M4.',
    specs: [{ key: 'chip', value: 'Apple M4', unit: '' }],
    media: [IMG.ipad],
    variants: [{ sku: 'sku-ipad-pro-m4-13', label: 'Space Black · 256GB Wi-Fi', seller: SELLER_APPLE, price: 34490000, stock: 20 }],
  },
  {
    spuKey: 'spu-mac-mini-m4',
    name: 'Mac mini M4',
    brand: 'Apple',
    cat: 'tablets',
    description: 'Compact desktop powerhouse with Apple M4 chip and 16GB RAM.',
    specs: [{ key: 'chip', value: 'Apple M4', unit: '' }],
    media: [IMG.macmini],
    variants: [{ sku: 'sku-mac-mini-m4', label: '16GB RAM · 256GB SSD', seller: SELLER_APPLE, price: 14990000, stock: 24 }],
  },

  // ---- Audio & Wearables (6 SPUs) ----
  {
    spuKey: 'spu-airpods-pro-2',
    name: 'AirPods Pro (2nd Gen)',
    brand: 'Apple',
    cat: 'audio',
    description: 'Active Noise Cancellation earbuds with USB-C MagSafe charging case.',
    specs: [{ key: 'anc', value: true, unit: '' }, { key: 'battery_hours', value: 30, unit: 'h' }],
    media: [IMG.airpods],
    variants: [{ sku: 'sku-airpods-pro2', label: 'USB-C MagSafe Case', seller: SELLER_APPLE, price: 6090000, stock: 45 }],
  },
  {
    spuKey: 'spu-airpods-max',
    name: 'AirPods Max',
    brand: 'Apple',
    cat: 'audio',
    description: 'Over-ear spatial audio headphones with USB-C.',
    specs: [{ key: 'anc', value: true, unit: '' }, { key: 'battery_hours', value: 20, unit: 'h' }],
    media: [IMG.airpodsMax],
    variants: [{ sku: 'sku-airpods-max-usbc', label: 'Midnight · USB-C', seller: SELLER_APPLE, price: 13990000, stock: 16 }],
  },
  {
    spuKey: 'spu-apple-watch-ultra-2',
    name: 'Apple Watch Ultra 2',
    brand: 'Apple',
    cat: 'audio',
    description: 'Rugged 49mm titanium adventure smartwatch.',
    specs: [{ key: 'anc', value: false, unit: '' }, { key: 'battery_hours', value: 36, unit: 'h' }],
    media: [IMG.watch1],
    variants: [{ sku: 'sku-aw-ultra2-black', label: 'Black Titanium · 49mm', seller: SELLER_APPLE, price: 22990000, stock: 14 }],
  },
  {
    spuKey: 'spu-apple-watch-s10',
    name: 'Apple Watch Series 10',
    brand: 'Apple',
    cat: 'audio',
    description: 'Sleek 46mm Jet Black smartwatch with wide-angle OLED display.',
    specs: [{ key: 'anc', value: false, unit: '' }, { key: 'battery_hours', value: 18, unit: 'h' }],
    media: [IMG.watch2],
    variants: [{ sku: 'sku-aw-s10-46', label: 'Jet Black · 46mm GPS', seller: SELLER_APPLE, price: 11490000, stock: 28 }],
  },
  {
    spuKey: 'spu-sony-wh1000xm5',
    name: 'Sony WH-1000XM5',
    brand: 'Sony',
    cat: 'audio',
    description: 'Industry-leading active noise cancelling wireless headphones.',
    specs: [{ key: 'anc', value: true, unit: '' }, { key: 'battery_hours', value: 30, unit: 'h' }],
    media: [IMG.sony1],
    variants: [{ sku: 'sku-sony-xm5', label: 'Platinum Silver · ANC', seller: SELLER_SONY, price: 8490000, stock: 15 }],
  },
  {
    spuKey: 'spu-sony-wh-ch520',
    name: 'Sony WH-CH520 (FLASH SALE -90%)',
    brand: 'Sony',
    cat: 'audio',
    description: 'Lightweight wireless on-ear headphones with 50-hour battery.',
    specs: [{ key: 'anc', value: false, unit: '' }, { key: 'battery_hours', value: 50, unit: 'h' }],
    media: [IMG.sony2],
    variants: [{ sku: 'sku-flash-headphone', label: 'Ocean Blue', seller: SELLER_SONY, price: 299000, stock: 1 }],
  },

  // ---- Accessories (5 SPUs) ----
  {
    spuKey: 'spu-anker-737',
    name: 'Anker 737 Power Bank',
    brand: 'Anker',
    cat: 'accessories',
    description: '24,000mAh 140W GaN USB-C portable charger with smart digital display.',
    specs: [{ key: 'category_type', value: 'Power Bank', unit: '' }],
    media: [IMG.powerbank],
    variants: [{ sku: 'sku-anker-737', label: '24.000mAh · 140W GaN', seller: SELLER_ANKER, price: 2490000, stock: 60 }],
  },
  {
    spuKey: 'spu-anker-nano',
    name: 'Anker Nano Charger',
    brand: 'Anker',
    cat: 'accessories',
    description: 'Ultra-compact 20W USB-C fast wall charger.',
    specs: [{ key: 'category_type', value: 'Charger', unit: '' }],
    media: [IMG.charger],
    variants: [{ sku: 'sku-anker-nano-20w', label: '20W USB-C Compact', seller: SELLER_ANKER, price: 390000, stock: 200 }],
  },
  {
    spuKey: 'spu-logitech-mx3s',
    name: 'Logitech MX Master 3S',
    brand: 'Logitech',
    cat: 'accessories',
    description: 'Ergonomic silent wireless performance mouse with 8K DPI sensor.',
    specs: [{ key: 'category_type', value: 'Mouse', unit: '' }],
    media: [IMG.mouse],
    variants: [{ sku: 'sku-logitech-mx3s', label: 'Graphite · Silent Wireless', seller: SELLER_ANKER, price: 2390000, stock: 40 }],
  },
  {
    spuKey: 'spu-logitech-m331',
    name: 'Chuot Logitech M331',
    brand: 'Logitech',
    cat: 'accessories',
    description: 'Quiet silent wireless mouse for office and study.',
    specs: [{ key: 'category_type', value: 'Mouse', unit: '' }],
    media: [IMG.mouse],
    variants: [{ sku: 'ACC-MOU-01', label: 'Silent Wireless Mouse', seller: SELLER_ANKER, price: 390000, stock: 80 }],
  },
  {
    spuKey: 'spu-tomtoc-bag-15',
    name: 'Balo laptop 15.6 inch',
    brand: 'Tomtoc',
    cat: 'accessories',
    description: 'Shockproof commuter backpack for 15.6-inch laptops.',
    specs: [{ key: 'category_type', value: 'Backpack', unit: '' }],
    media: [IMG.backpack],
    variants: [{ sku: 'ACC-BAG-01', label: 'Tomtoc Shockproof Backpack', seller: SELLER_ANKER, price: 690000, stock: 50 }],
  },

  // ---- Artisan Chocolate (10 SPUs) ----
  {
    spuKey: 'spu-choco-lindt-85',
    name: 'Lindt Excellence 85% Cocoa',
    brand: 'Lindt',
    cat: 'chocolate',
    description: 'Master-crafted Swiss dark chocolate bar with 85% cocoa.',
    specs: [{ key: 'cocoa_percent', value: 85, unit: '%' }, { key: 'weight_g', value: 100, unit: 'g' }],
    media: [IMG.choco1],
    variants: [{ sku: 'sku-choco-lindt-85', label: 'Dark Chocolate Bar · 100g', seller: SELLER_CHOCO, price: 135000, stock: 120 }],
  },
  {
    spuKey: 'spu-choco-ferrero-24',
    name: 'Ferrero Rocher T24',
    brand: 'Ferrero',
    cat: 'chocolate',
    description: 'Crispy hazelnut and milk chocolate gift box (24 pieces).',
    specs: [{ key: 'cocoa_percent', value: 35, unit: '%' }, { key: 'weight_g', value: 300, unit: 'g' }],
    media: [IMG.choco2],
    variants: [{ sku: 'sku-choco-ferrero-24', label: 'Hazelnut Gift Box · 24 pcs', seller: SELLER_CHOCO, price: 345000, stock: 85 }],
  },
  {
    spuKey: 'spu-choco-godiva-gold',
    name: 'Godiva Gold Ballotin',
    brand: 'Godiva',
    cat: 'chocolate',
    description: 'Assorted Belgian gourmet chocolate gift box (19 pieces).',
    specs: [{ key: 'cocoa_percent', value: 50, unit: '%' }, { key: 'weight_g', value: 215, unit: 'g' }],
    media: [IMG.choco3],
    variants: [{ sku: 'sku-choco-godiva-gold', label: 'Assorted Belgian · 19 pcs', seller: SELLER_CHOCO, price: 980000, stock: 40 }],
  },
  {
    spuKey: 'spu-choco-toblerone-360',
    name: 'Toblerone Swiss Milk',
    brand: 'Toblerone',
    cat: 'chocolate',
    description: 'Iconic Swiss milk chocolate with honey and almond nougat.',
    specs: [{ key: 'cocoa_percent', value: 28, unit: '%' }, { key: 'weight_g', value: 360, unit: 'g' }],
    media: [IMG.choco4],
    variants: [{ sku: 'sku-choco-toblerone-360', label: 'Honey & Almond Nougat · 360g', seller: SELLER_CHOCO, price: 215000, stock: 110 }],
  },
  {
    spuKey: 'spu-choco-royce-nama',
    name: 'Royce Nama Chocolate',
    brand: 'Royce',
    cat: 'chocolate',
    description: 'Fresh Japanese ganache chocolate Au Lait (20 pieces).',
    specs: [{ key: 'cocoa_percent', value: 45, unit: '%' }, { key: 'weight_g', value: 190, unit: 'g' }],
    media: [IMG.choco5],
    variants: [{ sku: 'sku-choco-royce-nama', label: 'Au Lait Fresh Box · 20 pcs', seller: SELLER_CHOCO, price: 360000, stock: 50 }],
  },
  {
    spuKey: 'spu-choco-marou-70',
    name: 'Marou Tien Giang 70%',
    brand: 'Marou',
    cat: 'chocolate',
    description: 'Single-origin Vietnamese craft dark chocolate.',
    specs: [{ key: 'cocoa_percent', value: 70, unit: '%' }, { key: 'weight_g', value: 80, unit: 'g' }],
    media: [IMG.choco1],
    variants: [{ sku: 'sku-choco-marou-70', label: 'Single-Origin Vietnam · 80g', seller: SELLER_CHOCO, price: 165000, stock: 95 }],
  },
  {
    spuKey: 'spu-choco-ghirardelli',
    name: 'Ghirardelli Intense Dark',
    brand: 'Ghirardelli',
    cat: 'chocolate',
    description: 'Intense dark chocolate with roasted almonds and sea salt.',
    specs: [{ key: 'cocoa_percent', value: 60, unit: '%' }, { key: 'weight_g', value: 100, unit: 'g' }],
    media: [IMG.choco2],
    variants: [{ sku: 'sku-choco-ghirardelli', label: 'Sea Salt Soiree · 100g', seller: SELLER_CHOCO, price: 155000, stock: 90 }],
  },
  {
    spuKey: 'spu-choco-ritter-nut',
    name: 'Ritter Sport Whole Hazelnuts',
    brand: 'Ritter Sport',
    cat: 'chocolate',
    description: 'German square milk chocolate packed with crunchy whole hazelnuts.',
    specs: [{ key: 'cocoa_percent', value: 30, unit: '%' }, { key: 'weight_g', value: 100, unit: 'g' }],
    media: [IMG.choco3],
    variants: [{ sku: 'sku-choco-ritter-nut', label: 'Milk Chocolate · 100g', seller: SELLER_CHOCO, price: 110000, stock: 140 }],
  },
  {
    spuKey: 'spu-choco-milka-alpine',
    name: 'Milka Alpine Milk',
    brand: 'Milka',
    cat: 'chocolate',
    description: 'Tender Alpine milk chocolate bar.',
    specs: [{ key: 'cocoa_percent', value: 30, unit: '%' }, { key: 'weight_g', value: 100, unit: 'g' }],
    media: [IMG.choco4],
    variants: [{ sku: 'sku-choco-milka-alpine', label: 'Creamy Bar · 100g', seller: SELLER_CHOCO, price: 85000, stock: 160 }],
  },
  {
    spuKey: 'spu-choco-kitkat-matcha',
    name: 'KitKat Uji Matcha Pack',
    brand: 'KitKat',
    cat: 'chocolate',
    description: 'Japanese edition Uji Matcha green tea wafer bars.',
    specs: [{ key: 'cocoa_percent', value: 25, unit: '%' }, { key: 'weight_g', value: 127, unit: 'g' }],
    media: [IMG.choco5],
    variants: [{ sku: 'sku-choco-kitkat-matcha', label: 'Japanese Edition · 11 mini bars', seller: SELLER_CHOCO, price: 145000, stock: 130 }],
  },

  // ---- Specialty Drinks (10 SPUs) ----
  {
    spuKey: 'spu-drink-coke-zero',
    name: 'Coca-Cola Zero Sugar',
    brand: 'Coca-Cola',
    cat: 'drinks',
    description: 'Crisp zero-sugar sparkling cola 6-pack.',
    specs: [{ key: 'origin', value: 'USA', unit: '' }],
    media: [IMG.drink1],
    variants: [{ sku: 'sku-drink-coke-zero-6', label: '6-Pack Cans · 320ml', seller: SELLER_DRINK, price: 72000, stock: 200 }],
  },
  {
    spuKey: 'spu-drink-uji-matcha',
    name: 'Uji Ceremonial Matcha Latte',
    brand: 'Uji Matcha',
    cat: 'drinks',
    description: 'First-harvest Kyoto Uji ceremonial matcha ready-to-drink lattes.',
    specs: [{ key: 'origin', value: 'Kyoto, Japan', unit: '' }],
    media: [IMG.drink2],
    variants: [{ sku: 'sku-drink-uji-matcha', label: 'Ready-to-Drink · 6 Bottles', seller: SELLER_DRINK, price: 240000, stock: 75 }],
  },
  {
    spuKey: 'spu-drink-sbux-coldbrew',
    name: 'Starbucks Cold Brew Concentrate',
    brand: 'Starbucks',
    cat: 'drinks',
    description: 'Smooth slow-steeped Signature Black cold brew coffee concentrate.',
    specs: [{ key: 'origin', value: 'USA', unit: '' }],
    media: [IMG.drink3],
    variants: [{ sku: 'sku-drink-sbux-coldbrew', label: 'Signature Black · 946ml', seller: SELLER_DRINK, price: 310000, stock: 65 }],
  },
  {
    spuKey: 'spu-drink-perrier',
    name: 'Perrier Sparkling Water',
    brand: 'Perrier',
    cat: 'drinks',
    description: 'French carbonated natural mineral water in glass bottles.',
    specs: [{ key: 'origin', value: 'France', unit: '' }],
    media: [IMG.drink4],
    variants: [{ sku: 'sku-drink-perrier-6', label: 'Glass Bottles · 6 x 330ml', seller: SELLER_DRINK, price: 225000, stock: 100 }],
  },
  {
    spuKey: 'spu-drink-redbull',
    name: 'Red Bull Energy Drink',
    brand: 'Red Bull',
    cat: 'drinks',
    description: 'Original carbonated energy drink 4-pack.',
    specs: [{ key: 'origin', value: 'Austria', unit: '' }],
    media: [IMG.drink5],
    variants: [{ sku: 'sku-drink-redbull-4', label: 'Original · 4-Pack 250ml', seller: SELLER_DRINK, price: 118000, stock: 180 }],
  },
  {
    spuKey: 'spu-drink-pocari',
    name: 'Pocari Sweat Ion Supply',
    brand: 'Pocari Sweat',
    cat: 'drinks',
    description: 'Refreshing Japanese electrolyte hydration value pack.',
    specs: [{ key: 'origin', value: 'Japan', unit: '' }],
    media: [IMG.drink4],
    variants: [{ sku: 'sku-drink-pocari-15', label: 'Value Pack · 3 x 1.5L', seller: SELLER_DRINK, price: 129000, stock: 150 }],
  },
  {
    spuKey: 'spu-drink-sanpellegrino',
    name: 'San Pellegrino Aranciata',
    brand: 'San Pellegrino',
    cat: 'drinks',
    description: 'Italian sparkling orange beverage made with sun-ripened oranges.',
    specs: [{ key: 'origin', value: 'Italy', unit: '' }],
    media: [IMG.drink5],
    variants: [{ sku: 'sku-drink-sanpellegrino', label: 'Italian Sparkling Orange · 6-Pack', seller: SELLER_DRINK, price: 265000, stock: 80 }],
  },
  {
    spuKey: 'spu-drink-oatly-barista',
    name: 'Oatly Barista Edition',
    brand: 'Oatly',
    cat: 'drinks',
    description: 'Foamable plant-based Swedish oat milk for coffee.',
    specs: [{ key: 'origin', value: 'Sweden', unit: '' }],
    media: [IMG.drink3],
    variants: [{ sku: 'sku-drink-oatly-barista', label: 'Oat Milk · 1L Carton', seller: SELLER_DRINK, price: 145000, stock: 110 }],
  },
  {
    spuKey: 'spu-drink-evian',
    name: 'evian Natural Spring Water',
    brand: 'evian',
    cat: 'drinks',
    description: 'Pure mineral water filtered through the French Alps.',
    specs: [{ key: 'origin', value: 'France', unit: '' }],
    media: [IMG.drink4],
    variants: [{ sku: 'sku-drink-evian-6', label: 'French Alps · 6 x 500ml', seller: SELLER_DRINK, price: 195000, stock: 130 }],
  },
  {
    spuKey: 'spu-drink-lipton-peach',
    name: 'Lipton Peach Iced Tea',
    brand: 'Lipton',
    cat: 'drinks',
    description: 'Refreshing peach-flavored black iced tea 6-pack.',
    specs: [{ key: 'origin', value: 'Vietnam', unit: '' }],
    media: [IMG.drink6],
    variants: [{ sku: 'sku-drink-lipton-peach', label: '6-Pack Bottles · 455ml', seller: SELLER_DRINK, price: 89000, stock: 190 }],
  },
];

export async function runCatalogSeed(targetDb = db, targetRedis = redis, targetEnv = env, { resetLegacy = false } = {}) {
  const pElec = `,${CAT.electronics},`;
  const pGourmet = `,${CAT.gourmet},`;
  const catPaths = {
    phones: `${pElec}${CAT.phones},`,
    laptops: `${pElec}${CAT.laptops},`,
    tablets: `${pElec}${CAT.tablets},`,
    audio: `${pElec}${CAT.audio},`,
    accessories: `${pElec}${CAT.accessories},`,
    chocolate: `${pGourmet}${CAT.chocolate},`,
    drinks: `${pGourmet}${CAT.drinks},`,
  };

  const categories = [
    { _id: CAT.electronics, name: 'Electronics', parentId: null, path: pElec, depth: 0, attributeDefinitions: [] },
    {
      _id: CAT.phones,
      name: 'Smartphones',
      parentId: CAT.electronics,
      path: catPaths.phones,
      depth: 1,
      attributeDefinitions: [
        { key: 'screen_size', type: 'number', unit: 'inch', required: true },
        { key: 'chip', type: 'string', unit: '', required: true },
      ],
    },
    {
      _id: CAT.laptops,
      name: 'Laptops',
      parentId: CAT.electronics,
      path: catPaths.laptops,
      depth: 1,
      attributeDefinitions: [
        { key: 'ram', type: 'number', unit: 'GB', required: true },
        { key: 'screen_size', type: 'number', unit: 'inch', required: true },
      ],
    },
    {
      _id: CAT.tablets,
      name: 'Tablets & Desktops',
      parentId: CAT.electronics,
      path: catPaths.tablets,
      depth: 1,
      attributeDefinitions: [{ key: 'chip', type: 'string', unit: '', required: false }],
    },
    {
      _id: CAT.audio,
      name: 'Audio & Wearables',
      parentId: CAT.electronics,
      path: catPaths.audio,
      depth: 1,
      attributeDefinitions: [
        { key: 'anc', type: 'boolean', unit: '', required: false },
        { key: 'battery_hours', type: 'number', unit: 'h', required: false },
      ],
    },
    {
      _id: CAT.accessories,
      name: 'Accessories',
      parentId: CAT.electronics,
      path: catPaths.accessories,
      depth: 1,
      attributeDefinitions: [{ key: 'category_type', type: 'string', unit: '', required: false }],
    },
    { _id: CAT.gourmet, name: 'Gourmet Food & Drinks', parentId: null, path: pGourmet, depth: 0, attributeDefinitions: [] },
    {
      _id: CAT.chocolate,
      name: 'Artisan Chocolate',
      parentId: CAT.gourmet,
      path: catPaths.chocolate,
      depth: 1,
      attributeDefinitions: [
        { key: 'cocoa_percent', type: 'number', unit: '%', required: false },
        { key: 'weight_g', type: 'number', unit: 'g', required: false },
      ],
    },
    {
      _id: CAT.drinks,
      name: 'Specialty Drinks',
      parentId: CAT.gourmet,
      path: catPaths.drinks,
      depth: 1,
      attributeDefinitions: [{ key: 'origin', type: 'string', unit: '', required: false }],
    },
  ];

  const sellers = [
    { _id: SELLER_APPLE, name: 'Apple Flagship Store', reputation: 4.9, active: true },
    { _id: SELLER_ANKER, name: 'Anker Official Store', reputation: 4.7, active: true },
    { _id: SELLER_SONY, name: 'Sony Center', reputation: 4.8, active: true },
    { _id: SELLER_CHOCO, name: 'Artisan Chocolate House', reputation: 4.8, active: true },
    { _id: SELLER_DRINK, name: 'Fresh Beverage Market', reputation: 4.7, active: true },
    { _id: SELLER_PARTNER, name: 'Saigon Retail Partner', reputation: 4.3, active: true },
  ];

  const products = [];
  const skus = [];
  const offers = [];
  const now = new Date();
  let skuCounter = 1;

  CATALOG_ITEMS.forEach((item, idx) => {
    const spuId = makeUuid('20000000', idx + 1);
    const variantValues = item.variants.map((v) => v.label);

    products.push({
      _id: spuId,
      inventorySpuId: item.spuKey,
      name: item.name,
      brand: item.brand,
      description: item.description,
      categoryId: CAT[item.cat],
      categoryPath: catPaths[item.cat],
      status: 'active',
      media: item.media.map((url, mIdx) => ({
        key: `seed/${item.spuKey}-${mIdx + 1}.jpg`,
        url,
        type: 'image/jpeg',
      })),
      specs: item.specs,
      variationAxes: [{ key: 'variant', values: variantValues }],
      createdAt: new Date(now.getTime() - idx * 1000),
      updatedAt: now,
    });

    for (const v of item.variants) {
      const skuId = makeUuid('30000000', skuCounter++);
      const attrs = [{ key: 'variant', value: v.label }];
      skus.push({
        _id: skuId,
        spuId,
        inventorySkuId: v.sku,
        barcode: v.sku.toUpperCase(),
        currency: env.CATALOG_CURRENCY,
        attributes: attrs,
        variantKey: JSON.stringify(attrs),
      });

      // Official seller offer (matches Home price & stock, free shipping)
      offers.push({
        _id: `offer-official-${v.sku}`,
        skuId,
        spuId,
        sellerId: v.seller,
        priceMinor: toPrice(v.price),
        shippingMinor: 0,
        stock: v.stock,
        active: true,
        currency: env.CATALOG_CURRENCY,
      });

      // Competing partner offer for Buy Box comparison
      const partnerPrice = Math.round(v.price * 1.02);
      const partnerShip = v.price >= 1000000 ? 50000 : 20000;
      offers.push({
        _id: `offer-partner-${v.sku}`,
        skuId,
        spuId,
        sellerId: SELLER_PARTNER,
        priceMinor: toPrice(partnerPrice),
        shippingMinor: toShip(partnerShip),
        stock: Math.max(3, Math.floor(v.stock / 3)),
        active: true,
        currency: env.CATALOG_CURRENCY,
      });
    }
  });

  // Clean up legacy demo-offer-* / old seed SKUs that collide on unique barcode
  if (resetLegacy) {
    await targetDb.collection('offers').deleteMany({});
    await targetDb.collection('skus').deleteMany({});
  } else {
    await targetDb.collection('offers').deleteMany({ _id: { $regex: '^demo-offer-' } });
    await targetDb.collection('skus').deleteMany({ barcode: { $regex: '^DEMO-' } });
  }

  for (const [collection, docs] of Object.entries({ categories, sellers, products, skus, offers })) {
    if (!docs.length) continue;
    await targetDb.collection(collection).bulkWrite(
      docs.map((doc) => ({
        updateOne: { filter: { _id: doc._id }, update: { $set: doc }, upsert: true },
      })),
      { ordered: false }
    );
  }

  const cache = createCache(targetRedis);
  await Promise.allSettled(products.map((p) => cache.invalidate(p._id)));
  console.log(
    `Catalog seed ready: ${categories.length} categories, ${products.length} SPUs, ${skus.length} SKUs, ${offers.length} offers (currency=${targetEnv.CATALOG_CURRENCY})`
  );
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  try {
    await connect();
    await indexes();
    await runCatalogSeed(db, redis, env);
  } finally {
    await Promise.allSettled([mongo.close(), redis.quit()]);
  }
}
