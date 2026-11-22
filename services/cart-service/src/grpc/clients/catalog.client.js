import { grpc, loadProto, deadline } from '../../config/grpc.js';

// TODO: khi nao goi moi tao client, de catalog-service tat thi cart van chay
// const { catalog } = loadProto('catalog.proto');
// const client = new catalog.CatalogService(process.env.CATALOG_GRPC_URL, grpc.credentials.createInsecure());

// tra ve [{ product_id, sku, name, price, is_active }]
export const getProductSnapshots = async (productIds) => {
  throw new Error('TODO: chua lam GetProductSnapshots');
};
