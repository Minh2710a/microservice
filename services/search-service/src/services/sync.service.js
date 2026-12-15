import { getProductsCollection } from '../config/mongo.js';

const BRAND_RULES = [
  { match: /^(iphone|ipad|macbook|airpods|apple watch|mac mini)\b/i, brand: 'Apple' },
  { match: /^ferrero rocher\b/i, brand: 'Ferrero Rocher' },
  { match: /^ritter sport\b/i, brand: 'Ritter Sport' },
  { match: /^coca-cola\b/i, brand: 'Coca-Cola' },
  { match: /^uji\b/i, brand: 'Uji Matcha' },
  { match: /^red bull\b/i, brand: 'Red Bull' },
  { match: /^pocari sweat\b/i, brand: 'Pocari Sweat' },
  { match: /^san pellegrino\b/i, brand: 'San Pellegrino' },
  { match: /^(lindt|godiva|toblerone|royce|marou|ghirardelli|milka|kitkat|starbucks|perrier|oatly|evian|lipton|anker|sony|logitech)\b/i, brand: null },
];

export const inferBrand = (row) => {
  const title = String(row.product_title || '').trim();
  const seller = String(row.seller_name || '').trim();

  if (seller.toLowerCase().includes('apple')) return 'Apple';

  for (const rule of BRAND_RULES) {
    const m = title.match(rule.match);
    if (m) {
      if (rule.brand) return rule.brand;
      const word = m[1];
      return word.toLowerCase() === 'evian' ? 'evian' : word.charAt(0).toUpperCase() + word.slice(1);
    }
  }

  return seller || title.split(/\s+/)[0] || 'Generic';
};

export const inferCategory = (row, brand) => {
  const sku = String(row.sku_id || '').toLowerCase();
  const seller = String(row.seller_name || '').toLowerCase();

  if (sku.startsWith('sku-choco-') || seller.includes('chocolate')) return 'Chocolate';
  if (sku.startsWith('sku-drink-') || seller.includes('beverage')) return 'Drinks';
  if (brand === 'Apple' || seller.includes('apple')) return 'Apple';
  return 'Electronics';
};

export const mapInventorySkuToProduct = (row) => {
  const title = String(row.product_title || row.sku_id || '').trim();
  const variantLabel = String(row.variant_label || '').trim();
  const sellerName = String(row.seller_name || '').trim();
  const brand = inferBrand(row);
  const category = inferCategory(row, brand);
  const name = variantLabel ? `${title} (${variantLabel})` : title;
  const ramMatch = variantLabel.match(/(\d+\s*GB)(?:\s*RAM|\s*\/)/i);

  const doc = {
    sku: row.sku_id,
    spuId: row.spu_id,
    name,
    title,
    variantLabel,
    brand,
    category,
    sellerName,
    description: [title, variantLabel, brand, category, sellerName].filter(Boolean).join(' · '),
    price: Number(row.unit_price) || 0,
    imageUrl: String(row.thumbnail_url || '').trim(),
    availableStock: Number(row.available_stock ?? 0),
    isFlashSale: Boolean(row.is_flash_sale),
    attributes: ramMatch ? { ram: ramMatch[1].replace(/\s+/g, '') } : {},
    is_active: true,
    updatedAt: new Date(),
  };

  return doc;
};

export const fetchInventorySkus = async (inventoryApiUrl) => {
  const baseUrl = String(inventoryApiUrl || '').replace(/\/+$/, '');
  if (!baseUrl) {
    throw new Error('INVENTORY_API_URL is required to sync products from inventory-service.');
  }

  const res = await fetch(`${baseUrl}/api/inventory/skus`);
  if (!res.ok) {
    throw new Error(`Failed to fetch inventory SKUs (${res.status} ${res.statusText})`);
  }

  const data = await res.json();
  if (!Array.isArray(data?.skus)) {
    throw new Error('Unexpected response format from inventory-service /api/inventory/skus');
  }

  return data.skus;
};

export const syncInventoryToMongo = async ({ inventoryApiUrl, pruneStale = true } = {}) => {
  const skus = await fetchInventorySkus(inventoryApiUrl);
  const col = await getProductsCollection();
  const now = new Date();

  await col.createIndex({ sku: 1 }, { unique: true });

  const docs = skus.map(mapInventorySkuToProduct);
  if (docs.length > 0) {
    await col.bulkWrite(
      docs.map((doc) => ({
        updateOne: {
          filter: { sku: doc.sku },
          update: {
            $set: doc,
            $setOnInsert: { createdAt: now },
          },
          upsert: true,
        },
      })),
      { ordered: false }
    );
  }

  let deletedCount = 0;
  if (pruneStale && docs.length > 0) {
    const activeSkus = docs.map((d) => d.sku);
    const delResult = await col.deleteMany({ sku: { $nin: activeSkus } });
    deletedCount = delResult.deletedCount || 0;
  }

  return { syncedCount: docs.length, deletedCount };
};
