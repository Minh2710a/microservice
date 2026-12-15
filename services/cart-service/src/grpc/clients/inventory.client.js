import { grpc, loadProto, deadline, CHANNEL_OPTIONS } from '../../config/grpc.js';

let client = null;

const getClient = () => {
  if (!client) {
    const { inventory } = loadProto('inventory.proto');
    const url = process.env.INVENTORY_GRPC_URL || 'localhost:50054';
    client = new inventory.InventoryService(url, grpc.credentials.createInsecure(), CHANNEL_OPTIONS);
  }
  return client;
};

const buildMetadata = () => {
  const md = new grpc.Metadata();
  if (process.env.INTERNAL_API_KEY) {
    md.add('x-internal-key', process.env.INTERNAL_API_KEY);
  }
  return md;
};

// tra ve [{ sku, available }]
export const checkStock = (skus) => {
  return new Promise((resolve, reject) => {
    if (!skus || skus.length === 0) return resolve([]);

    getClient().CheckStock({ skus }, buildMetadata(), { deadline: deadline() }, (err, res) => {
      if (err) return reject(err);
      resolve(res.items || []);
    });
  });
};

// tra ve [{ sku_id, spu_id, product_title, variant_label, thumbnail_url, unit_price, available_stock, ... }]
export const getSkuSnapshots = (skuIds) => {
  return new Promise((resolve, reject) => {
    if (!skuIds || skuIds.length === 0) return resolve([]);

    getClient().GetSkuSnapshots({ sku_ids: skuIds }, buildMetadata(), { deadline: deadline() }, (err, res) => {
      if (err) return reject(err);
      resolve(res.skus || []);
    });
  });
};
