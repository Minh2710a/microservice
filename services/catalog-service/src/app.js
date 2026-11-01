import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { catalogRoutes } from './routes/catalog.routes.js';
import { errorHandler } from './middleware/http.js';
export function createApp(dependencies) {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors({ origin: dependencies.env.CLIENT_URL, credentials: true }));
  app.use(express.json({ limit: '128kb' }));
  // Per-process limits; use a shared gateway limiter when deploying multiple replicas.
  const writeLimiter = rateLimit({ windowMs: 60000, limit: 120, standardHeaders: 'draft-7', legacyHeaders: false });
  app.use('/api/catalog', catalogRoutes({ ...dependencies, writeLimiter }));
  app.use((req, res) => res.status(404).json({ success: false, message: 'Route not found' }));
  app.use(errorHandler);
  return app;
}
