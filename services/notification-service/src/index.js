import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import notificationRoutes from './routes/notification.routes.js';
import { ingestInternalEvent } from './controllers/notification.controller.js';
import { testDbConnection } from './config/db.js';
import { connectedUsersCount } from './services/sse.hub.js';
import { startNotificationMessaging } from './messaging/notification.messaging.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 4007;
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
      if (!origin || allowedOrigins.includes(origin)) callback(null, true);
      else callback(new Error(`Origin ${origin} not allowed by CORS`));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-internal-key'],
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
  res.status(200).json({ status: 'healthy', service: 'notification-service', sseUsers: connectedUsersCount(), timestamp: new Date().toISOString() });
});

app.get('/api/notifications/health', async (req, res) => {
  const dbOk = await testDbConnection();
  res.status(200).json({
    status: 'ok',
    service: 'notification-service',
    sseConnectedUsers: connectedUsersCount(),
    connections: { neonDb: dbOk ? 'connected' : 'disconnected_or_not_configured' },
  });
});

// Internal event receiver (used when RabbitMQ is not enabled)
app.post('/internal/events', ingestInternalEvent);

// Public authenticated notification & watchlist routes
app.use('/api/notifications', notificationRoutes);

app.use((req, res) => {
  res.status(404).json({ success: false, message: `Cannot ${req.method} ${req.originalUrl}` });
});

app.use((err, req, res, next) => {
  console.error('[Global Error Handler]:', err.stack || err.message);
  res.status(err.status || 500).json({ success: false, message: err.message || 'Internal Server Error' });
});

app.listen(PORT, async () => {
  console.log(`===============================================`);
  console.log(`🔔 [notification-service] running on http://localhost:${PORT}`);
  console.log(`🌐 CORS enabled for: ${CLIENT_URL}`);
  console.log(`===============================================`);

  await testDbConnection();
  await startNotificationMessaging();
});

export default app;
