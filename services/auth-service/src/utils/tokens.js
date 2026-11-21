import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';

dotenv.config();

export const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'super_secret_access_jwt_key_amazon_clone_min_32_chars';
export const REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'super_secret_refresh_jwt_key_amazon_clone_min_32_chars';
const ACCESS_EXPIRES_IN = process.env.JWT_ACCESS_EXPIRES_IN || '15m';
const REFRESH_EXPIRES_IN = process.env.JWT_REFRESH_EXPIRES_IN || '7d';

/**
 * Access token. `sid` ties the token to one device session so that the
 * session-management endpoints know which device is "current".
 */
export const signAccessToken = (user, sid) =>
  jwt.sign(
    {
      userId: user.id,
      email: user.email,
      name: user.full_name, // lets other services show a reviewer name without calling auth-service
      role: user.role,
      sid,
    },
    ACCESS_SECRET,
    { expiresIn: ACCESS_EXPIRES_IN }
  );

/**
 * Refresh token. `jti` is unique per issued token; Redis only remembers the latest
 * `jti` of each session, which is what makes rotation + reuse detection possible.
 */
export const signRefreshToken = ({ userId, sid, jti }) =>
  jwt.sign({ userId, sid, jti }, REFRESH_SECRET, { expiresIn: REFRESH_EXPIRES_IN });

/**
 * Verify a refresh token's signature (and expiry unless `ignoreExpiration`).
 * Throws on failure.
 */
export const verifyRefreshToken = (token, { ignoreExpiration = false } = {}) =>
  jwt.verify(token, REFRESH_SECRET, { ignoreExpiration });

