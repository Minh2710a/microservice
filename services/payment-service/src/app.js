import express from 'express';
import { requireInternalAuth } from './middleware/internalAuth.js';
import * as providers from './providers/index.js';
import { verifyStripeWebhook } from './providers/stripe.js';
import { processStripeEvent, processVnpayNotification } from './services/callbacks.js';
import * as orderClient from './config/orderClient.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const clientUrl = () => process.env.CLIENT_URL || 'http://localhost:3000';
const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);
const validAmount = (amount) => typeof amount === 'number' && Number.isSafeInteger(amount) && amount >= 0;

export const createApp = ({ provider = providers, orders = orderClient } = {}) => {
  const app = express();
  app.disable('x-powered-by');
  app.get(['/health', '/api/payments/health'], (req, res) => res.json({ status: 'healthy', service: 'payment-service' }));

  // Provider authentication uses the original bytes, before JSON parsing.
  app.post('/api/payments/webhooks/stripe', express.raw({ type: 'application/json', limit: '256kb' }), asyncRoute(async (req, res) => {
    let event;
    try { event = verifyStripeWebhook(req.body.toString('utf8'), req.get('stripe-signature')); }
    catch { return res.status(400).json({ received: false, message: 'Invalid signature.' }); }
    const result = await processStripeEvent(event, orders);
    if (result?.statusCode >= 400) {
      if (!['PAYMENT_MISMATCH', 'ORDER_NOT_FOUND'].includes(result.body.code)) {
        return res.status(503).json({ received: false });
      }
      console.warn(`[Payment] Stripe event rejected: ${result.body.code}`);
    }
    return res.json({ received: true });
  }));

  app.get('/api/payments/vnpay/return', async (req, res) => {
    try {
      const result = await processVnpayNotification(req.query, { ...orders, readOnly: true });
      const path = result.orderId ? `/orders/${result.orderId}?payment=pending` : '/orders?payment=invalid';
      return res.redirect(`${clientUrl()}${path}`);
    } catch { return res.redirect(`${clientUrl()}/orders?payment=error`); }
  });
  app.get('/api/payments/vnpay/ipn', async (req, res) => {
    try {
      const result = await processVnpayNotification(req.query, orders);
      return res.json({ RspCode: result.code, Message: result.message });
    } catch { return res.json({ RspCode: '99', Message: 'Payment processing unavailable' }); }
  });

  app.use('/internal/payments', requireInternalAuth, express.json({ limit: '32kb' }));
  app.get('/internal/payments/config', (req, res) => res.json({
    success: true,
    config: { payment_methods: provider.availablePaymentMethods(), demo_enabled: provider.mockEnabled() },
  }));
  app.post('/internal/payments/sessions', asyncRoute(async (req, res) => {
    const { method, order, context = {} } = req.body || {};
    if (typeof method !== 'string' || !provider.isPaymentMethodAvailable(method) ||
        !UUID.test(order?.id || '') || typeof order?.order_code !== 'string' ||
        !/^[A-Za-z0-9-]{1,64}$/.test(order.order_code) || !validAmount(order?.total_amount) ||
        (order.currency && order.currency !== 'VND') ||
        (order.reservation_expires_at && !Number.isFinite(Date.parse(order.reservation_expires_at))) ||
        !context || typeof context !== 'object' ||
        (context.ipAddress !== undefined && (typeof context.ipAddress !== 'string' || context.ipAddress.length > 64))) {
      return res.status(400).json({ success: false, message: 'Invalid payment session request.' });
    }
    const session = await provider.createPaymentSession(method, order, context);
    return res.status(201).json({ success: true, session });
  }));
  app.post('/internal/payments/mock', asyncRoute(async (req, res) => {
    if (!provider.mockEnabled()) return res.status(404).json({ success: false });
    const { orderId, outcome, payment } = req.body || {};
    if (!UUID.test(orderId || '') || !['success', 'failed'].includes(outcome) ||
        payment?.method !== 'mock' || payment.sessionId !== `mock_${orderId}` ||
        !validAmount(payment.amount) || payment.currency !== 'VND') {
      return res.status(400).json({ success: false, message: 'Invalid mock payment.' });
    }
    const result = await orders.handlePaymentResult({ orderId, outcome, payment });
    return res.status(result.statusCode).json(result.body);
  }));
  app.post('/internal/payments/refunds', asyncRoute(async (req, res) => {
    const input = req.body || {};
    if (!['mock', 'stripe', 'vnpay'].includes(input.method) ||
        (input.method === 'mock' && !provider.mockEnabled()) ||
        typeof input.sessionId !== 'string' || !input.sessionId || input.sessionId.length > 255 ||
        !validAmount(input.amount) || input.amount <= 0 ||
        typeof input.idempotencyKey !== 'string' || !/^[A-Za-z0-9_-]{8,100}$/.test(input.idempotencyKey)) {
      return res.status(400).json({ success: false, message: 'Invalid refund request.' });
    }
    return res.json({ success: true, refund: await provider.refundPayment(input) });
  }));
  app.use((req, res) => res.status(404).json({ success: false, message: 'Not found.' }));
  app.use((error, req, res, next) => {
    console.error('[Payment Service]', error.message);
    res.status(error.type === 'entity.parse.failed' ? 400 : 503).json({ success: false, message: 'Payment request could not be processed.' });
  });
  return app;
};
