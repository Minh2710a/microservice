import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';

dotenv.config();

const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'super_secret_access_jwt_key_amazon_clone_min_32_chars';

const extractToken = (req) => {
  const header = req.headers.authorization || req.headers.Authorization;
  if (header && header.startsWith('Bearer ')) return header.split(' ')[1];
  // Browser EventSource (SSE) cannot send custom Authorization headers: allow ?token=...
  if (typeof req.query?.token === 'string' && req.query.token.length > 10) return req.query.token;
  return null;
};

export const verifyAccessToken = (req, res, next) => {
  const token = extractToken(req);
  if (!token) {
    return res.status(401).json({ success: false, message: 'Access token is missing or malformed' });
  }
  try {
    req.user = jwt.verify(token, ACCESS_SECRET);
    return next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ success: false, message: 'Access token has expired', code: 'TOKEN_EXPIRED' });
    }
    return res.status(401).json({ success: false, message: 'Invalid access token', code: 'INVALID_TOKEN' });
  }
};
