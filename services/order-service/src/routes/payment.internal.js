import { Router } from 'express';
import { timingSafeEqual } from 'node:crypto';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const METHODS = ['mock', 'stripe', 'vnpay'];
const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

// Only payment-service can submit results or look up a provider session.
export const createPaymentInternalRouter = ({ query, handlePaymentResult }) => {
  const router = Router();
  router.use((req, res, next) => {
    const secret = process.env.PAYMENT_INTERNAL_API_KEY;
    if (!secret) return res.status(503).json({ success: false, message: 'Payment authentication is not configured.' });
    const expected = Buffer.from(secret);
    const actual = Buffer.from(req.get('X-Payment-Internal-Key') || '');
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
      return res.status(401).json({ success: false, message: 'Unauthorized.' });
    }
    return next();
  });
  router.get('/sessions/:method/:sessionId', asyncRoute(async (req, res) => {
    const { method, sessionId } = req.params;
    if (!METHODS.includes(method) || !sessionId || sessionId.length > 255) {
      return res.status(400).json({ success: false });
    }
    const found = await query(
      'SELECT id, total_amount, currency FROM orders WHERE payment_method = $1 AND payment_session_id = $2',
      [method, sessionId]
    );
    if (!found.rowCount) return res.status(404).json({ success: false, code: 'ORDER_NOT_FOUND' });
    return res.json({ success: true, order: found.rows[0] });
  }));
  router.post('/results', asyncRoute(async (req, res) => {
    const { orderId, outcome, payment } = req.body || {};
    if (!UUID.test(orderId || '') || !['success', 'failed'].includes(outcome) ||
        !METHODS.includes(payment?.method) || typeof payment.sessionId !== 'string' ||
        !payment.sessionId || payment.sessionId.length > 255 ||
        !Number.isSafeInteger(payment.amount) || payment.amount < 0 ||
        typeof payment.currency !== 'string' || payment.currency.toUpperCase() !== 'VND') {
      return res.status(400).json({ success: false, code: 'PAYMENT_MISMATCH' });
    }
    if (payment.method === 'mock' &&
        (process.env.NODE_ENV === 'production' || process.env.ENABLE_DEMO_ENDPOINTS === 'false')) {
      return res.status(400).json({ success: false, code: 'PAYMENT_MISMATCH' });
    }
    const result = await handlePaymentResult({ orderId, outcome, payment });
    return res.status(result.statusCode).json(result.body);
  }));
  return router;
};
