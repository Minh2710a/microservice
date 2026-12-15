import jwt from 'jsonwebtoken';
export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export const asyncRoute = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
export function authenticate(secret) {
  return (req, res, next) => {
    try {
      const token = req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1];
      if (!token) throw new Error();
      const claims = jwt.verify(token, secret, { algorithms: ['HS256'] });
      if (!claims.userId || !['customer', 'seller', 'admin'].includes(claims.role)) throw new Error();
      req.user = claims;
      next();
    } catch { next(new HttpError(401, 'Missing, invalid or expired access token')); }
  };
}
export const roles = (...allowed) => (req, res, next) => {
  if (!allowed.includes(req.user?.role)) return next(new HttpError(403, 'Insufficient role'));
  next();
};
export function errorHandler(err, req, res, next) { // eslint-disable-line no-unused-vars
  if (err.name === 'ZodError') return res.status(400).json({ success: false, message: 'Invalid input', errors: err.issues });
  if (err.code === 11000) return res.status(409).json({ success: false, message: 'Duplicate category, barcode, variant or seller offer' });
  const status = err.status || (err.type === 'entity.parse.failed' ? 400 : 500);
  if (status >= 500) console.error('[catalog]', err.name);
  res.status(status).json({ success: false, message: status < 500 ? err.message : 'Catalog temporarily unavailable' });
}
