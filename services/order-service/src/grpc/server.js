import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import grpc from '@grpc/grpc-js';
import protoLoader from '@grpc/proto-loader';
import { query } from '../config/db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const monorepoProtoPath = path.resolve(__dirname, '../../../../proto/order.proto');
const localProtoPath = path.resolve(__dirname, '../../proto/order.proto');
const PROTO_PATH =
  process.env.ORDER_PROTO_PATH || (fs.existsSync(monorepoProtoPath) ? monorepoProtoPath : localProtoPath);

const INTERNAL_API_KEY = process.env.INTERNAL_API_KEY || '';
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const definition = protoLoader.loadSync(PROTO_PATH, {
  keepCase: true,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true,
});
const orderProto = grpc.loadPackageDefinition(definition).order;

/**
 * Verified Purchase: has the user received (sub-order DELIVERED) this product?
 * Returns the most recent such package (its seller is who may answer / reply).
 */
export const checkVerifiedPurchase = async ({ userId, spuId }) => {
  if (!UUID_REGEX.test(userId || '') || !spuId) return { is_verified: false };

  const result = await query(
    `SELECT s.id AS sub_order_id, s.seller_id, s.delivered_at, i.sku_id, i.variant_label
     FROM sub_orders s JOIN order_items i ON i.sub_order_id = s.id
     WHERE s.user_id = $1 AND s.status = 'DELIVERED' AND i.spu_id = $2
     ORDER BY s.delivered_at DESC NULLS LAST LIMIT 1`,
    [userId, spuId]
  );
  if (result.rowCount === 0) return { is_verified: false };

  const row = result.rows[0];
  return {
    is_verified: true,
    sub_order_id: row.sub_order_id,
    sku_id: row.sku_id,
    variant_label: row.variant_label || '',
    seller_id: row.seller_id,
    delivered_at: row.delivered_at ? new Date(row.delivered_at).toISOString() : '',
  };
};

export const startGrpcServer = () =>
  new Promise((resolve, reject) => {
    const server = new grpc.Server();

    server.addService(orderProto.OrderService.service, {
      CheckVerifiedPurchase: async (call, callback) => {
        if (INTERNAL_API_KEY && call.metadata.get('x-internal-key')[0] !== INTERNAL_API_KEY) {
          return callback({ code: grpc.status.UNAUTHENTICATED, message: 'Invalid internal key' });
        }
        try {
          return callback(null, await checkVerifiedPurchase({ userId: call.request.user_id, spuId: call.request.spu_id }));
        } catch (error) {
          console.error('[gRPC] CheckVerifiedPurchase error:', error);
          return callback({ code: grpc.status.INTERNAL, message: 'Internal error' });
        }
      },
    });

    const port = process.env.GRPC_PORT || 50055;
    server.bindAsync(`0.0.0.0:${port}`, grpc.ServerCredentials.createInsecure(), (error, boundPort) => {
      if (error) return reject(error);
      console.log(`📡 [order-service] gRPC listening on :${boundPort}`);
      return resolve(server);
    });
  });
