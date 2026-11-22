import { getProductSnapshots } from '../grpc/clients/catalog.client.js';
import { checkStock } from '../grpc/clients/inventory.client.js';

// check gia va ton kho luc mo gio hang
// - goi catalog lay gia moi, goi inventory lay so luong con
// - gia khac priceAtAdd -> PRICE_CHANGED { sku, name, oldPrice, newPrice }
// - het hang / khong du -> OUT_OF_STOCK / INSUFFICIENT_STOCK { sku, available }
// grpc loi hoac timeout thi van tra gio hang, chi la khong co alert
export const validateCart = async (items) => {
  throw new Error('TODO: chua lam validateCart');
};
