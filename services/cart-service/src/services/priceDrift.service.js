import { getProductSnapshots } from '../grpc/clients/catalog.client.js';
import { checkStock, getSkuSnapshots } from '../grpc/clients/inventory.client.js';

// Uu tien lay gia + ton kho truc tiep tu inventory-service (NeonDB, gRPC :50054).
// Neu inventory-service khong chay thi fallback sang catalog-service (gRPC :50052).
export const fetchInventorySnapshots = async (skus) => {
  try {
    const list = await getSkuSnapshots(skus);
    const map = {};
    for (const s of list) {
      map[s.sku_id] = {
        sku: s.sku_id,
        spuId: s.spu_id,
        name: s.product_title,
        variant: s.variant_label,
        thumbnailUrl: s.thumbnail_url,
        price: Number(s.unit_price),
        available: Number(s.available_stock),
        is_active: true,
      };
    }
    return map;
  } catch (err) {
    console.warn('[cart] inventory GetSkuSnapshots grpc loi:', err.message);
    return null;
  }
};

// lay gia hien tai tu catalog (fallback)
export const fetchPrices = async (productIds, skus = []) => {
  if (skus.length > 0) {
    const invMap = await fetchInventorySnapshots(skus);
    if (invMap) return invMap;
  }
  try {
    const snapshots = await getProductSnapshots(productIds);
    const map = {};
    for (const p of snapshots) map[p.sku] = p;
    return map;
  } catch (err) {
    console.warn('[cart] catalog grpc loi:', err.message);
    return null;
  }
};

const fetchStock = async (skus) => {
  try {
    const list = await checkStock(skus);
    const map = {};
    for (const s of list) map[s.sku] = s.available;
    return map;
  } catch (err) {
    console.warn('[cart] inventory CheckStock grpc loi:', err.message);
    return null;
  }
};

// check gia va ton kho luc mo gio hang
// - gia khac priceAtAdd -> PRICE_CHANGED { sku, name, oldPrice, newPrice }
// - het hang / khong du -> OUT_OF_STOCK / INSUFFICIENT_STOCK { sku, available }
// grpc loi hoac timeout thi van tra gio hang, chi la khong co alert
export const validateCart = async (items) => {
  if (items.length === 0) return { items: [], alerts: [] };

  const skus = items.map((i) => i.sku);
  const invMap = await fetchInventorySnapshots(skus);

  let prices = invMap;
  let stock = null;

  if (invMap) {
    stock = {};
    for (const sku of Object.keys(invMap)) {
      stock[sku] = invMap[sku].available;
    }
  } else {
    const [catPrices, invStock] = await Promise.all([
      fetchPrices(items.map((i) => i.productId)),
      fetchStock(skus),
    ]);
    prices = catPrices;
    stock = invStock;
  }

  const alerts = [];
  const result = items.map((item) => {
    const snap = prices ? prices[item.sku] : null;
    const price = snap ? snap.price : item.priceAtAdd;

    if (snap && snap.price !== item.priceAtAdd) {
      alerts.push({
        type: 'PRICE_CHANGED',
        sku: item.sku,
        name: item.name,
        oldPrice: item.priceAtAdd,
        newPrice: snap.price,
      });
    }

    let available = stock ? stock[item.sku] : undefined;
    if (snap && snap.is_active === false) available = 0;

    if (available !== undefined) {
      if (available <= 0) {
        alerts.push({ type: 'OUT_OF_STOCK', sku: item.sku, name: item.name, available: 0 });
      } else if (available < item.qty) {
        alerts.push({ type: 'INSUFFICIENT_STOCK', sku: item.sku, name: item.name, available });
      }
    }

    return {
      ...item,
      price,
      thumbnailUrl: item.thumbnailUrl || snap?.thumbnailUrl || '',
      spuId: item.spuId || snap?.spuId || item.productId,
    };
  });

  return { items: result, alerts };
};
