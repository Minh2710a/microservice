import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { catalogRoutes } from './routes/catalog.routes.js';
import { errorHandler } from './middleware/http.js';
export function createApp(dependencies) {
  const app = express();
  app.disable('x-powered-by');
  if (dependencies.env.TRUST_PROXY || dependencies.env.NODE_ENV === 'production') {
    app.set('trust proxy', Number(dependencies.env.TRUST_PROXY) || 1);
  }
  const allowedOrigins = [
    ...dependencies.env.CLIENT_URL.split(',').map((o) => o.trim()).filter(Boolean),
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
    })
  );
  app.use(express.json({ limit: '128kb' }));
  app.get('/health', (req, res) => {
    res.status(200).json({ status: 'healthy', service: 'catalog-service', timestamp: new Date().toISOString() });
  });
  // Per-process limits; use a shared gateway limiter when deploying multiple replicas.
  const writeLimiter = rateLimit({ windowMs: 60000, limit: 120, standardHeaders: 'draft-7', legacyHeaders: false });
  app.use('/api/catalog', catalogRoutes({ ...dependencies, writeLimiter }));
  app.use((req, res) => res.status(404).json({ success: false, message: 'Route not found' }));
  app.use(errorHandler);
  return app;
}
