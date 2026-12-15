import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import inventoryRoutes from './routes/inventory.routes.js';
import { testDbConnection } from './config/db.js';
import { testRedisConnection } from './config/redis.js';
import { syncRedisFromDb, LOCK_STRATEGY } from './services/inventory.service.js';
import { startGrpcServer } from './grpc/server.js';
import { startExpiryWorker } from './workers/expiry.worker.js';
import { startInventoryMessaging } from './messaging/inventory.messaging.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 4008;
const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:3000';

if (process.env.TRUST_PROXY || process.env.NODE_ENV === 'production') {
  app.set('trust proxy', Number(process.env.TRUST_PROXY) || 1);
}

const allowedOrigins = [
  ...CLIENT_URL.split(',').map((o) => o.trim()).filter(Boolean),
  'http://localhost:3000',
  'http://127.0.0.1:3000',
];

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error(`Origin ${origin} not allowed by CORS`));
      }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

app.use(express.json({ limit: '2mb' }));

if (process.env.NODE_ENV !== 'production') {
  app.use((req, res, next) => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`);
    next();
  });
}

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'healthy', service: 'inventory-service', timestamp: new Date().toISOString() });
});

app.get('/api/inventory/health', async (req, res) => {
  const [dbOk, redisOk] = await Promise.all([testDbConnection(), testRedisConnection()]);
  res.status(200).json({
    status: 'ok',
    service: 'inventory-service',
    lockStrategy: LOCK_STRATEGY,
    connections: {
      neonDb: dbOk ? 'connected' : 'disconnected_or_not_configured',
      upstashRedis: redisOk ? 'connected' : 'disconnected_or_not_configured',
    },
  });
});

app.use('/api/inventory', inventoryRoutes);

app.use((req, res) => {
  res.status(404).json({ success: false, message: `Cannot ${req.method} ${req.originalUrl}` });
});

app.use((err, req, res, next) => {
  console.error('[Global Error Handler]:', err.stack || err.message);
  res.status(err.status || 500).json({ success: false, message: err.message || 'Internal Server Error' });
});

app.listen(PORT, async () => {
  console.log(`===============================================`);
  console.log(`🚀 [inventory-service] running on http://localhost:${PORT}`);
  console.log(`🌐 CORS enabled for: ${CLIENT_URL}`);
  console.log(`🔒 DB lock strategy: ${LOCK_STRATEGY}`);
  console.log(`===============================================`);

  const [dbOk, redisOk] = await Promise.all([testDbConnection(), testRedisConnection()]);

  // NeonDB is the source of truth: make the Redis gate match it before taking traffic
  if (dbOk && redisOk) {
    try {
      const count = await syncRedisFromDb();
      console.log(`[Inventory] Redis stock cache synced from NeonDB (${count} SKUs).`);
    } catch (error) {
      console.warn('[Inventory] Initial Redis sync failed:', error.message);
    }
  }

  try {
    await startGrpcServer();
  } catch (error) {
    console.error('[inventory-service] Failed to start gRPC server:', error.message);
  }

  await startInventoryMessaging();
  startExpiryWorker();
});

export default app;
