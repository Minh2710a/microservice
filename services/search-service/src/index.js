import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import searchRoutes from './routes/search.routes.js';
import { testMongoConnection } from './config/mongo.js';
import { testRedisConnection } from './config/redis.js';

const app = express();
const PORT = process.env.PORT || 4003;
const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:3000';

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
  })
);
app.use(express.json());

app.get('/health', async (req, res) => {
  const [mongoOk, redisOk] = await Promise.all([testMongoConnection(), testRedisConnection()]);
  res.status(200).json({
    status: 'ok',
    service: 'search-service',
    connections: {
      mongoAtlas: mongoOk ? 'connected' : 'disconnected_or_not_configured',
      upstashRedis: redisOk ? 'connected' : 'disconnected_or_not_configured',
    },
  });
});

app.use('/api/search', searchRoutes);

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
  console.log(`[search-service] running on http://localhost:${PORT}`);
  await testMongoConnection();
  await testRedisConnection();
});

export default app;
