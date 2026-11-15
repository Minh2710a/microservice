import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import cartRoutes from './routes/cart.routes.js';
import { testRedisConnection } from './config/redis.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 4004;
const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:3000';

app.use(
  cors({
    origin: [CLIENT_URL, 'http://localhost:3000', 'http://127.0.0.1:3000'],
    credentials: true, // can de gui cookie guest
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);
app.use(cookieParser());
app.use(express.json());

app.get('/health', async (req, res) => {
  const redisOk = await testRedisConnection();
  res.status(200).json({
    status: 'ok',
    service: 'cart-service',
    connections: { upstashRedis: redisOk ? 'connected' : 'disconnected_or_not_configured' },
  });
});

app.use('/api/cart', cartRoutes);

app.use((req, res) => {
  res.status(404).json({ success: false, message: `Cannot ${req.method} ${req.originalUrl}` });
});

app.use((err, req, res, next) => {
  console.error('[Global Error Handler]:', err.stack || err.message);
  res.status(err.status || 500).json({
    success: false,
    message: err.message || 'Internal Server Error',
  });
});

app.listen(PORT, async () => {
  console.log(`[cart-service] running on http://localhost:${PORT}`);
  await testRedisConnection();
});

export default app;
