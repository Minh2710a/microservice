import { Router } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { mockEnabled } from '../config/demo.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const QR_SESSION = /^qr_[A-Za-z0-9_-]{32}$/;
const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

// Only payment-service can submit results or look up a provider session.
export const createPaymentInternalRouter = ({ query, handlePaymentResult, expireOrder }) => {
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
    if (method !== 'qr' || !QR_SESSION.test(sessionId)) {
      return res.status(400).json({ success: false });
    }
    const found = await query(
      `SELECT id, order_code, total_amount, currency, status, reservation_expires_at,
                     buyer_name, shipping_fee, discount_amount,
                     (SELECT json_agg(json_build_object(
                         'title', i.product_title, 'variant', i.variant_label,
                         'quantity', i.quantity, 'line_total', i.line_total
                       ) ORDER BY i.product_title, i.variant_label)
                      FROM order_items i WHERE i.parent_order_id = orders.id) AS items
              FROM orders WHERE payment_method = $1 AND payment_session_id = $2`,
      [method, sessionId]
    );
    if (!found.rowCount) return res.status(404).json({ success: false, code: 'ORDER_NOT_FOUND' });
    return res.json({ success: true, order: { ...found.rows[0], demo_enabled: mockEnabled() } });
  }));
  router.post('/results', asyncRoute(async (req, res) => {
    const { orderId, outcome, payment } = req.body || {};
    const demoExpire = outcome === 'expired' && mockEnabled();
    if (!UUID.test(orderId || '') || (!demoExpire && !['success', 'cancelled'].includes(outcome)) ||
        payment?.method !== 'qr' || !QR_SESSION.test(payment.sessionId) ||
        !Number.isSafeInteger(payment.amount) || payment.amount < 0 ||
        typeof payment.currency !== 'string' || payment.currency.toUpperCase() !== 'VND') {
      return res.status(400).json({ success: false, code: 'PAYMENT_MISMATCH' });
    }
    if (demoExpire) {
      const expired = await expireOrder(orderId, { requireDue: false, payment });
      if (!expired) return res.status(409).json({ success: false, code: 'NOT_AWAITING_PAYMENT' });
      return res.json({ success: true });
    }
    const result = await handlePaymentResult({ orderId, outcome, payment });
    return res.status(result.statusCode).json(result.body);
  }));
  return router;
};
