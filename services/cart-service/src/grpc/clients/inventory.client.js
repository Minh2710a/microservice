import { grpc, loadProto, deadline, CHANNEL_OPTIONS } from '../../config/grpc.js';

// giong ben catalog, can thi moi tao client
let client = null;

const getClient = () => {
  if (!client) {
    const { inventory } = loadProto('inventory.proto');
    const url = process.env.INVENTORY_GRPC_URL || 'localhost:50054';
    client = new inventory.InventoryService(url, grpc.credentials.createInsecure(), CHANNEL_OPTIONS);
  }
  return client;
};

// tra ve [{ sku, available }]
export const checkStock = (skus) => {
  return new Promise((resolve, reject) => {
    if (skus.length === 0) return resolve([]);

    getClient().CheckStock({ skus }, { deadline: deadline() }, (err, res) => {
      if (err) return reject(err);
      resolve(res.items || []);
    });
  });
};
