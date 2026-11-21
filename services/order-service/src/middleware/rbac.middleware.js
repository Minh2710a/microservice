/**
 * Role check on the role inside the access token (set by auth-service).
 * Use AFTER verifyAccessToken. Data ownership is always enforced in SQL (seller_id = userId),
 * so a stale role in a 15-minute-old token cannot expose another seller's orders.
 */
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
