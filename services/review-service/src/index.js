import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import reviewRoutes from './routes/review.routes.js';
import { startMongo, testMongo } from './config/mongo.js';
import { testRedisConnection } from './config/redis.js';
import { r2Enabled } from './config/r2.js';
import { startReviewMessaging } from './messaging/review.messaging.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 4006;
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
    allowedHeaders: ['Content-Type', 'Authorization'],
    exposedHeaders: ['Retry-After', 'X-RateLimit-Limit', 'X-RateLimit-Remaining'],
  })
);

app.use(express.json({ limit: '50kb' }));

if (process.env.NODE_ENV !== 'production') {
  app.use((req, res, next) => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`);
    next();
  });
}

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'healthy', service: 'review-service', timestamp: new Date().toISOString() });
});

app.get('/api/reviews/health', async (req, res) => {
  const [mongoOk, redisOk] = await Promise.all([testMongo(), testRedisConnection()]);
  res.status(200).json({
    status: 'ok',
    service: 'review-service',
    photoUpload: r2Enabled() ? 'cloudflare-r2' : 'image-links-only',
    connections: {
      mongodb: mongoOk ? 'connected' : 'disconnected_or_not_configured',
      upstashRedis: redisOk ? 'connected' : 'disconnected_or_not_configured',
    },
  });
});

app.use('/api/reviews', reviewRoutes);

app.use((req, res) => {
  res.status(404).json({ success: false, message: `Cannot ${req.method} ${req.originalUrl}` });
});

app.use((err, req, res, next) => {
  console.error('[Global Error Handler]:', err.stack || err.message);
  res.status(err.status || 500).json({ success: false, message: err.message || 'Internal Server Error' });
});

app.listen(PORT, async () => {
  console.log(`===============================================`);
  console.log(`🚀 [review-service] running on http://localhost:${PORT}`);
  console.log(`🌐 CORS enabled for: ${CLIENT_URL}`);
  console.log(`📷 Photo upload: ${r2Enabled() ? 'Cloudflare R2 (presigned URLs)' : 'image links only (R2 not configured)'}`);
  console.log(`===============================================`);

  await testRedisConnection();
  await startMongo();
  await startReviewMessaging();
});

export default app;
