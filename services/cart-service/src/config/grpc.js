import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// file .proto de chung o thu muc proto/ ngoai cung
export const PROTO_DIR = path.resolve(__dirname, '../../../../proto');

export const loadProto = (file) =>
  grpc.loadPackageDefinition(
    protoLoader.loadSync(path.join(PROTO_DIR, file), {
      keepCase: true,
      longs: Number,
      defaults: true,
      oneofs: true,
    })
  );

export const GRPC_TIMEOUT_MS = Number(process.env.GRPC_TIMEOUT_MS) || 2000;
export const deadline = () => new Date(Date.now() + GRPC_TIMEOUT_MS);

export { grpc };
