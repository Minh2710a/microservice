import { timingSafeEqual } from 'node:crypto';

export const requireInternalAuth = (req, res, next) => {
  const secret = process.env.PAYMENT_INTERNAL_API_KEY;
  if (!secret) return res.status(503).json({ success: false, message: 'Internal payment authentication is not configured.' });
  const provided = Buffer.from(req.get('X-Payment-Internal-Key') || '');
  const expected = Buffer.from(secret);
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return res.status(401).json({ success: false, message: 'Unauthorized.' });
  }
  return next();
};
