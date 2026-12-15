import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import authRoutes from './routes/auth.routes.js';
import { testDbConnection } from './config/db.js';
import { testRedisConnection } from './config/redis.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 4001;
const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:3000';

// Behind a reverse proxy / load balancer set TRUST_PROXY (e.g. 1) so that req.ip (used by the
// rate limiter and the device list) is the real client IP. Leave unset when exposed directly,
// otherwise clients could spoof X-Forwarded-For and dodge the rate limits.
if (process.env.TRUST_PROXY) {
  const trustProxy = Number(process.env.TRUST_PROXY);
  app.set('trust proxy', Number.isNaN(trustProxy) ? process.env.TRUST_PROXY : trustProxy);
}

// Configure CORS for Next.js frontend with credentials (supports comma-separated CLIENT_URL)
const envOrigins = CLIENT_URL.split(',').map((o) => o.trim()).filter(Boolean);
const allowedOrigins = [
  ...envOrigins,
  'http://localhost:3000',
  'http://127.0.0.1:3000',
];

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (e.g. mobile apps, curl, postman)
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error(`Origin ${origin} not allowed by CORS`));
      }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

app.use(cookieParser());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Request logging in development
if (process.env.NODE_ENV !== 'production') {
  app.use((req, res, next) => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`);
    next();
  });
}

// Health check endpoint
app.get('/health', async (req, res) => {
  res.status(200).json({
    status: 'healthy',
    service: 'auth-service',
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/auth/health', async (req, res) => {
  const [dbOk, redisOk] = await Promise.all([
    testDbConnection(),
    testRedisConnection(),
  ]);

  res.status(200).json({
    status: 'ok',
    service: 'auth-service',
    connections: {
      neonDb: dbOk ? 'connected' : 'disconnected_or_not_configured',
      upstashRedis: redisOk ? 'connected' : 'disconnected_or_not_configured',
    },
    clientOrigin: CLIENT_URL,
  });
});

// Authentication routes
app.use('/api/auth', authRoutes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `Cannot ${req.method} ${req.originalUrl}`,
  });
});

// Global error handler
app.use((err, req, res, next) => {
  console.error('[Global Error Handler]:', err.stack || err.message);
  res.status(err.status || 500).json({
    success: false,
    message: err.message || 'Internal Server Error',
  });
});

// Start Express server
app.listen(PORT, async () => {
  console.log(`===============================================`);
  console.log(`🚀 [auth-service] running on http://localhost:${PORT}`);
  console.log(`🌐 CORS enabled for: ${CLIENT_URL}`);
  console.log(`⚙️  Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log(`===============================================`);

  // Verify connections on startup
  await testDbConnection();
  await testRedisConnection();
});

export default app;
