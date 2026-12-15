/**
 * Role check on the role inside the access token (set by auth-service).
 * Use AFTER verifyAccessToken:  router.get('/x', verifyAccessToken, requireRole('seller', 'admin'), handler)
 * The token role can be up to 15 minutes old; ownership of data is always enforced separately
 * in SQL (seller_id = userId), so a stale role cannot expose another seller's data.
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
