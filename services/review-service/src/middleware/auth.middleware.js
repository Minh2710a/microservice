import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';

dotenv.config();

// Must be the same secret auth-service signs access tokens with
const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'super_secret_access_jwt_key_amazon_clone_min_32_chars';

const readToken = (req) => {
  const header = req.headers.authorization || req.headers.Authorization;
  return header && header.startsWith('Bearer ') ? header.split(' ')[1] : null;
};

export const verifyAccessToken = (req, res, next) => {
  const token = readToken(req);
  if (!token) {
    return res.status(401).json({ success: false, message: 'Access token is missing or malformed' });
  }

  try {
    req.user = jwt.verify(token, ACCESS_SECRET); // { userId, email, name, role, sid }
    return next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ success: false, message: 'Access token has expired', code: 'TOKEN_EXPIRED' });
    }
    return res.status(401).json({ success: false, message: 'Invalid access token', code: 'INVALID_TOKEN' });
  }
};

/** Public routes that behave a little differently for signed-in users ("did I vote?"). Never fails. */
export const optionalAuth = (req, res, next) => {
  const token = readToken(req);
  if (token) {
    try {
      req.user = jwt.verify(token, ACCESS_SECRET);
    } catch {
      /* expired / bad token on a public route: treat as anonymous */
    }
  }
  return next();
};

export const requireRole = (...roles) => (req, res, next) => {
  if (!req.user?.role || !roles.includes(req.user.role)) {
    return res.status(403).json({
      success: false,
      code: 'FORBIDDEN',
      message: 'You do not have permission to perform this action.',
    });
  }
  return next();
};

/** Name shown next to a review / answer. Old tokens carry no name: fall back to a masked email. */
export const displayName = (user) => {
  const name = typeof user?.name === 'string' ? user.name.trim() : '';
  if (name) return name.slice(0, 100);
  const local = String(user?.email || 'user').split('@')[0];
  return `${local.slice(0, 2)}***`;
};
