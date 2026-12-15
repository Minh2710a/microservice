import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import grpc from '@grpc/grpc-js';
import protoLoader from '@grpc/proto-loader';
import dotenv from 'dotenv';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const monorepoProtoDir = path.resolve(__dirname, '../../../../proto');
const localProtoDir = path.resolve(__dirname, '../../proto');
const PROTO_DIR =
  process.env.PROTO_DIR || (fs.existsSync(monorepoProtoDir) ? monorepoProtoDir : localProtoDir);

const TIMEOUT_MS = Number(process.env.GRPC_TIMEOUT_MS) || 5000;
const INTERNAL_API_KEY = process.env.INTERNAL_API_KEY || '';

const load = (file, pkg) =>
  grpc.loadPackageDefinition(
    protoLoader.loadSync(path.join(PROTO_DIR, file), { keepCase: true, longs: String, enums: String, defaults: true, oneofs: true })
  )[pkg];

const orderClient = new (load('order.proto', 'order').OrderService)(
  process.env.ORDER_GRPC_URL || 'localhost:50055',
  grpc.credentials.createInsecure()
);
const inventoryClient = new (load('inventory.proto', 'inventory').InventoryService)(
  process.env.INVENTORY_GRPC_URL || 'localhost:50054',
  grpc.credentials.createInsecure()
);

/** Thrown when another service cannot be reached (≠ a business "no"). */
export class UpstreamUnavailableError extends Error {
  constructor(message) {
    super(message);
    this.name = 'UpstreamUnavailableError';
  }
}

const call = (client, method, request) =>
  new Promise((resolve, reject) => {
    const metadata = new grpc.Metadata();
    if (INTERNAL_API_KEY) metadata.set('x-internal-key', INTERNAL_API_KEY);

    client[method](request, metadata, { deadline: Date.now() + TIMEOUT_MS }, (error, response) => {
      if (error) return reject(new UpstreamUnavailableError(`${method} failed: ${error.message}`));
      return resolve(response);
    });
  });

export const orderService = {
  /** Authoritative "Verified Purchase": did this user receive (DELIVERED) the product? */
  checkVerifiedPurchase: ({ userId, spuId }) => call(orderClient, 'CheckVerifiedPurchase', { user_id: userId, spu_id: spuId }),
};

export const inventoryService = {
  /** Sellers selling a product (empty array => the product does not exist). */
  getSpuSellers: (spuId) => call(inventoryClient, 'GetSpuSellers', { spu_id: spuId }).then((r) => r.sellers || []),
};
