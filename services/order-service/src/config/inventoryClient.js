import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import grpc from '@grpc/grpc-js';
import protoLoader from '@grpc/proto-loader';
import dotenv from 'dotenv';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const monorepoProtoPath = path.resolve(__dirname, '../../../../proto/inventory.proto');
const localProtoPath = path.resolve(__dirname, '../../proto/inventory.proto');
const PROTO_PATH =
  process.env.PROTO_PATH || (fs.existsSync(monorepoProtoPath) ? monorepoProtoPath : localProtoPath);

const GRPC_URL = process.env.INVENTORY_GRPC_URL || 'localhost:50054';
const TIMEOUT_MS = Number(process.env.GRPC_TIMEOUT_MS) || 15000;
const INTERNAL_API_KEY = process.env.INTERNAL_API_KEY || '';

const definition = protoLoader.loadSync(PROTO_PATH, {
  keepCase: true,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true,
});
const inventoryProto = grpc.loadPackageDefinition(definition).inventory;

const client = new inventoryProto.InventoryService(GRPC_URL, grpc.credentials.createInsecure());

/** Thrown when inventory-service cannot be reached (≠ a business "no"). */
export class InventoryUnavailableError extends Error {
  constructor(message) {
    super(message);
    this.name = 'InventoryUnavailableError';
  }
}

const call = (method, request) =>
  new Promise((resolve, reject) => {
    const metadata = new grpc.Metadata();
    if (INTERNAL_API_KEY) metadata.set('x-internal-key', INTERNAL_API_KEY);

    client[method](request, metadata, { deadline: Date.now() + TIMEOUT_MS }, (error, response) => {
      if (error) {
        return reject(new InventoryUnavailableError(`inventory-service ${method} failed: ${error.message}`));
      }
      return resolve(response);
    });
  });

export const inventory = {
  getSkuSnapshots: (skuIds) => call('GetSkuSnapshots', { sku_ids: skuIds }).then((r) => r.skus || []),
  reserveStock: ({ orderId, userId, items, ttlSeconds }) =>
    call('ReserveStock', { order_id: orderId, user_id: userId, items, ttl_seconds: ttlSeconds }),
  commitReservation: ({ reservationId, orderId }) =>
    call('CommitReservation', { reservation_id: reservationId, order_id: orderId }),
  releaseReservation: ({ reservationId, orderId, reason, expired = false }) =>
    call('ReleaseReservation', { reservation_id: reservationId, order_id: orderId, reason, expired }),
  returnStock: ({ subOrderId, orderId, items, reason }) =>
    call('ReturnStock', { sub_order_id: subOrderId, order_id: orderId, items, reason }),
};
