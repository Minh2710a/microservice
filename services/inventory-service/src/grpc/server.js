import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import grpc from '@grpc/grpc-js';
import protoLoader from '@grpc/proto-loader';
import {
  reserveStock,
  commitReservation,
  releaseReservation,
  returnStock,
  getSkuSnapshots,
  getSpuSellers,
} from '../services/inventory.service.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Supports monorepo (../../../../proto) and standalone Railway service (../../proto)
const monorepoProtoPath = path.resolve(__dirname, '../../../../proto/inventory.proto');
const localProtoPath = path.resolve(__dirname, '../../proto/inventory.proto');
export const PROTO_PATH =
  process.env.PROTO_PATH || (fs.existsSync(monorepoProtoPath) ? monorepoProtoPath : localProtoPath);

const INTERNAL_API_KEY = process.env.INTERNAL_API_KEY || '';

const definition = protoLoader.loadSync(PROTO_PATH, {
  keepCase: true,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true,
});
const inventoryProto = grpc.loadPackageDefinition(definition).inventory;

/** Wrap a handler: optional shared-secret check + business-level error mapping. */
const handler = (fn) => async (call, callback) => {
  if (INTERNAL_API_KEY && call.metadata.get('x-internal-key')[0] !== INTERNAL_API_KEY) {
    return callback({ code: grpc.status.UNAUTHENTICATED, message: 'Invalid internal key' });
  }
  try {
    return callback(null, await fn(call.request));
  } catch (error) {
    console.error('[gRPC] handler error:', error);
    return callback({ code: grpc.status.INTERNAL, message: 'Internal error' });
  }
};

export const startGrpcServer = () =>
  new Promise((resolve, reject) => {
    const server = new grpc.Server();

    server.addService(inventoryProto.InventoryService.service, {
      CheckStock: handler(async (req) => {
        const snapshots = await getSkuSnapshots(req.skus || []);
        return {
          items: snapshots.map((s) => ({
            sku: s.sku_id,
            available: Number(s.available_stock || 0),
          })),
        };
      }),
      ReserveStock: handler((req) =>
        reserveStock({
          orderId: req.order_id,
          userId: req.user_id,
          items: req.items,
          ttlSeconds: req.ttl_seconds,
        })
      ),
      CommitReservation: handler((req) =>
        commitReservation({ reservationId: req.reservation_id, orderId: req.order_id })
      ),
      ReleaseReservation: handler((req) =>
        releaseReservation({
          reservationId: req.reservation_id,
          orderId: req.order_id,
          reason: req.reason,
          expired: req.expired,
        })
      ),
      ReturnStock: handler((req) =>
        returnStock({
          subOrderId: req.sub_order_id,
          orderId: req.order_id,
          items: req.items,
          reason: req.reason,
        })
      ),
      GetSkuSnapshots: handler(async (req) => ({ skus: await getSkuSnapshots(req.sku_ids) })),
      GetSpuSellers: handler(async (req) => ({ sellers: await getSpuSellers(req.spu_id) })),
    });

    const port = process.env.GRPC_PORT || 50054;
    server.bindAsync(`0.0.0.0:${port}`, grpc.ServerCredentials.createInsecure(), (error, boundPort) => {
      if (error) return reject(error);
      console.log(`📡 [inventory-service] gRPC listening on :${boundPort}`);
      return resolve(server);
    });
  });
