import { grpc, loadProto, deadline } from '../../config/grpc.js';

// TODO: giong ben catalog, can thi moi tao client
// const { inventory } = loadProto('inventory.proto');
// const client = new inventory.InventoryService(process.env.INVENTORY_GRPC_URL, grpc.credentials.createInsecure());

// tra ve [{ sku, available }]
export const checkStock = async (skus) => {
  throw new Error('TODO: chua lam CheckStock');
};
