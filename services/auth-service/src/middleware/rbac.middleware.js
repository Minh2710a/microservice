import { query } from '../config/db.js';
import { sessionExists } from '../services/session.service.js';

export const ROLES = Object.freeze({
  CUSTOMER: 'customer',
  SELLER: 'seller',
  ADMIN: 'admin',
});

/**
 * Role-based access control. Use AFTER verifyAccessToken.
 *
 *   router.get('/x', verifyAccessToken, requireRole('admin'), handler)
 *   router.get('/y', verifyAccessToken, requireRole('seller', 'admin'), handler)
 *
 * The role inside an access token can be up to 15 minutes old. For privileged actions pass
 * `{ fresh: true }` as the LAST argument to re-read the role from NeonDB:
 *
 *   requireRole('admin', { fresh: true })
 */
export const requireRole = (...args) => {
  const last = args[args.length - 1];
  const isOptions = last !== null && typeof last === 'object' && !Array.isArray(last);
  const options = isOptions ? args.pop() : {};
  const allowedRoles = args.flat();

  return async (req, res, next) => {
    let role = req.user?.role;

    if (options.fresh) {
      try {
        const result = await query('SELECT role FROM users WHERE id = $1 LIMIT 1', [req.user?.userId]);
        role = result.rows[0]?.role;
      } catch (error) {
        console.error('[RBAC] Failed to verify role from database:', error.message);
        return res.status(500).json({ success: false, message: 'Unable to verify permissions.' });
      }
    }

    if (!role || !allowedRoles.includes(role)) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN',
        message: 'You do not have permission to perform this action.',
      });
    }

    return next();
  };
};

/**
 * Ensures the device session of the access token has not been revoked
 * (sign out / "log out other devices" / reuse detection). Access tokens are otherwise
 * stateless and would stay valid until they expire. Use AFTER verifyAccessToken.
 */
export const requireActiveSession = async (req, res, next) => {
  try {
    if (!(await sessionExists(req.user?.userId, req.user?.sid))) {
      return res.status(401).json({
        success: false,
        code: 'SESSION_REVOKED',
        message: 'This session is no longer active. Please sign in again.',
      });
    }
    return next();
  } catch (error) {
    console.error('[Session] Failed to check session:', error.message);
    return res.status(503).json({
      success: false,
      code: 'SESSION_STORE_UNAVAILABLE',
      message: 'Session service is temporarily unavailable.',
    });
  }
};
