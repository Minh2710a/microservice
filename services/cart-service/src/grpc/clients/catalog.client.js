import { grpc, loadProto, deadline, CHANNEL_OPTIONS } from '../../config/grpc.js';

// khi nao goi moi tao client, de catalog-service tat thi cart van chay
let client = null;

const getClient = () => {
  if (!client) {
    const { catalog } = loadProto('catalog.proto');
    const url = process.env.CATALOG_GRPC_URL || 'localhost:50052';
    client = new catalog.CatalogService(url, grpc.credentials.createInsecure(), CHANNEL_OPTIONS);
  }
  return client;
};

// tra ve [{ product_id, sku, name, price, is_active }]
export const getProductSnapshots = (productIds) => {
  return new Promise((resolve, reject) => {
    if (productIds.length === 0) return resolve([]);

    getClient().GetProductSnapshots(
      { product_ids: productIds },
      { deadline: deadline() },
      (err, res) => {
        if (err) return reject(err);
        resolve(res.products || []);
      }
    );
  });
};
