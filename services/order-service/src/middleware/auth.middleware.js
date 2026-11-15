import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';

dotenv.config();

// Must be the same secret auth-service signs access tokens with
const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'super_secret_access_jwt_key_amazon_clone_min_32_chars';

export const verifyAccessToken = (req, res, next) => {
  const authHeader = req.headers.authorization || req.headers.Authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, message: 'Access token is missing or malformed' });
  }

  try {
    req.user = jwt.verify(authHeader.split(' ')[1], ACCESS_SECRET); // { userId, email, role, sid }
    return next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ success: false, message: 'Access token has expired', code: 'TOKEN_EXPIRED' });
    }
    return res.status(401).json({ success: false, message: 'Invalid access token', code: 'INVALID_TOKEN' });
  }
};
