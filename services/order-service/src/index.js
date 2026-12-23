import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import orderRoutes from './routes/order.routes.js';
import { query, testDbConnection } from './config/db.js';
import { testRedisConnection } from './config/redis.js';
import { startOrderSweeper } from './workers/order.sweeper.js';
import { startOrderMessaging } from './messaging/order.messaging.js';
import { startGrpcServer } from './grpc/server.js';
import { getPaymentConfig } from './config/paymentClient.js';
import { createPaymentInternalRouter } from './routes/payment.internal.js';
import { expireOrder, handlePaymentResult } from './services/order.saga.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 4005;
const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:3000';

// Behind a reverse proxy set TRUST_PROXY (e.g. 1) so req.ip is the real client IP
if (process.env.TRUST_PROXY || process.env.NODE_ENV === 'production') {
  const trustProxy = Number(process.env.TRUST_PROXY);
  app.set('trust proxy', Number.isNaN(trustProxy) ? (process.env.TRUST_PROXY || 1) : trustProxy);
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
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
    // Let the browser read these (the UI shows replays and rate-limit hints)
    exposedHeaders: ['X-Idempotency-Replayed', 'Retry-After', 'X-RateLimit-Limit', 'X-RateLimit-Remaining'],
  })
);

app.use(express.json());
app.use('/internal/payments', createPaymentInternalRouter({ query, handlePaymentResult, expireOrder }));

if (process.env.NODE_ENV !== 'production') {
  app.use((req, res, next) => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`);
    next();
  });
}

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'healthy', service: 'order-service', timestamp: new Date().toISOString() });
});

app.get('/api/orders/health', async (req, res) => {
  const [dbOk, redisOk, paymentConfig] = await Promise.all([
    testDbConnection(), testRedisConnection(), getPaymentConfig().catch(() => null),
  ]);
  res.status(200).json({
    status: 'ok',
    service: 'order-service',
    paymentMethods: paymentConfig?.payment_methods || [],
    connections: {
      paymentService: paymentConfig ? 'connected' : 'disconnected_or_not_configured',
      neonDb: dbOk ? 'connected' : 'disconnected_or_not_configured',
      upstashRedis: redisOk ? 'connected' : 'disconnected_or_not_configured',
    },
  });
});

app.use('/api/orders', orderRoutes);

app.use((req, res) => {
  res.status(404).json({ success: false, message: `Cannot ${req.method} ${req.originalUrl}` });
});

app.use((err, req, res, next) => {
  console.error('[Global Error Handler]:', err.stack || err.message);
  res.status(err.status || 500).json({ success: false, message: err.message || 'Internal Server Error' });
});

app.listen(PORT, async () => {
  console.log(`===============================================`);
  console.log(`🚀 [order-service] running on http://localhost:${PORT}`);
  console.log(`🌐 CORS enabled for: ${CLIENT_URL}`);
  console.log(`Payment service: ${process.env.PAYMENT_SERVICE_URL || 'http://localhost:4009'}`);
  console.log(`===============================================`);

  await testDbConnection();
  await testRedisConnection();

  try {
    await startGrpcServer();
  } catch (error) {
    console.error('[order-service] Failed to start gRPC server:', error.message);
  }

  await startOrderMessaging();
  startOrderSweeper();
});

export default app;
