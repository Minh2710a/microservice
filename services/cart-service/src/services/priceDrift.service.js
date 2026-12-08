import { getProductSnapshots } from '../grpc/clients/catalog.client.js';
import { checkStock } from '../grpc/clients/inventory.client.js';

// lay gia hien tai tu catalog, loi thi tra ve null (khong lam sap gio hang)
export const fetchPrices = async (productIds) => {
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
    console.warn('[cart] inventory grpc loi:', err.message);
    return null;
  }
};

// check gia va ton kho luc mo gio hang
// - goi catalog lay gia moi, goi inventory lay so luong con
// - gia khac priceAtAdd -> PRICE_CHANGED { sku, name, oldPrice, newPrice }
// - het hang / khong du -> OUT_OF_STOCK / INSUFFICIENT_STOCK { sku, available }
// grpc loi hoac timeout thi van tra gio hang, chi la khong co alert
// tra ve { items (co them field price = gia hien tai), alerts }
export const validateCart = async (items) => {
  if (items.length === 0) return { items: [], alerts: [] };

  // goi 2 ben cung luc cho nhanh
  const [prices, stock] = await Promise.all([
    fetchPrices(items.map((i) => i.productId)),
    fetchStock(items.map((i) => i.sku)),
  ]);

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

    // san pham bi an tren catalog cung coi nhu het hang
    let available = stock ? stock[item.sku] : undefined;
    if (snap && !snap.is_active) available = 0;

    if (available !== undefined) {
      if (available <= 0) {
        alerts.push({ type: 'OUT_OF_STOCK', sku: item.sku, name: item.name, available: 0 });
      } else if (available < item.qty) {
        alerts.push({ type: 'INSUFFICIENT_STOCK', sku: item.sku, name: item.name, available });
      }
    }

    return { ...item, price };
  });

  return { items: result, alerts };
};
