import express from 'express';
import { createHash, randomBytes } from 'node:crypto';
import { requireInternalAuth } from './middleware/internalAuth.js';
import * as orderClient from './config/orderClient.js';
import { createQrRouter, QR_SESSION } from './qr.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const validAmount = amount => Number.isSafeInteger(amount) && amount >= 0;
const checkoutPath = '/amazon-clone/checkout/payment';

export function createApp({ orders = orderClient, publicOnly = false } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(checkoutPath, createQrRouter(orders));
  if (!publicOnly) {
    app.get(['/health', '/api/payments/health'], (req, res) => {
      res.json({ status: 'healthy', service: 'payment-service' });
    });
    app.use('/internal/payments', requireInternalAuth, express.json({ limit: '32kb' }));
    app.get('/internal/payments/config', (req, res) => {
      res.json({ success: true, config: { payment_methods: ['qr'] } });
    });
    app.post('/internal/payments/sessions', (req, res) => {
      const { method, order } = req.body || {};
      if (method !== 'qr' || !UUID.test(order?.id || '') || !validAmount(order.total_amount) ||
          order.currency !== 'VND' || !(Date.parse(order.reservation_expires_at) > Date.now())) {
        return res.status(400).json({ success: false, message: 'Invalid payment session request.' });
      }
      const sessionId = 'qr_' + randomBytes(24).toString('base64url');
      const base = process.env.PAYMENT_PUBLIC_URL || 'http://localhost:4009';
      const url = new URL(`${checkoutPath}/${sessionId}`, base);
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
        return res.sendStatus(503);
      }
      return res.status(201).json({ success: true, session: { sessionId, url: url.href } });
    });
    app.post('/internal/payments/refunds', (req, res) => {
      const { method, sessionId, amount, idempotencyKey } = req.body || {};
      if (method !== 'qr' || !QR_SESSION.test(sessionId) || !validAmount(amount) || amount === 0 ||
          typeof idempotencyKey !== 'string' || !/^[A-Za-z0-9_-]{8,100}$/.test(idempotencyKey)) {
        return res.status(400).json({ success: false, message: 'Invalid refund request.' });
      }
      // Stable reference for an order adjustment. No payment processor is involved.
      const reference = createHash('sha256').update(sessionId + ':' + idempotencyKey).digest('hex').slice(0, 32);
      return res.json({ success: true, refund: { status: 'REFUNDED', refundId: 'qr_re_' + reference, amount } });
    });
  }
  app.use((req, res) => res.sendStatus(404));
  app.use((error, req, res, next) => {
    res.sendStatus(error.status >= 400 && error.status < 500 ? error.status : 503);
  });
  return app;
}
