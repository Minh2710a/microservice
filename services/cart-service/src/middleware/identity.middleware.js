import 'dotenv/config';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';

const ACCESS_SECRET =
  process.env.JWT_ACCESS_SECRET || 'super_secret_access_jwt_key_amazon_clone_min_32_chars';

export const GUEST_COOKIE = 'cart_guest_id';

const isProduction = () => process.env.NODE_ENV === 'production';

export const getGuestCookieOptions = (maxAgeMs) => ({
  httpOnly: true,
  sameSite: isProduction() ? 'none' : 'lax',
  secure: isProduction(),
  path: '/',
  ...(maxAgeMs !== undefined ? { maxAge: maxAgeMs } : {}),
});

// xac dinh gio hang cua ai
// co token hop le -> user, khong co -> guest (lay id tu cookie, chua co thi tao moi)
// req.guestId giu lai de luc /merge con biet gio guest nao
export const resolveCartOwner = (req, res, next) => {
  const authHeader = req.headers.authorization || '';
  let userId = null;

  if (authHeader.startsWith('Bearer ')) {
    try {
      const decoded = jwt.verify(authHeader.split(' ')[1], ACCESS_SECRET);
      userId = decoded.userId;
    } catch (err) {
      return res
        .status(401)
        .json({ success: false, message: 'Invalid access token', code: 'INVALID_TOKEN' });
    }
  }

  req.guestId = req.cookies ? req.cookies[GUEST_COOKIE] : null;
  if (!req.guestId) req.guestId = null;

  if (userId) {
    req.cartOwner = { type: 'user', id: userId };
    return next();
  }

  if (!req.guestId) {
    req.guestId = crypto.randomUUID();
    const ttl = Number(process.env.GUEST_CART_TTL_SECONDS) || 2592000; // 30 ngay
    res.cookie(GUEST_COOKIE, req.guestId, getGuestCookieOptions(ttl * 1000));
  }

  req.cartOwner = { type: 'guest', id: req.guestId };
  next();
};

// route nao bat buoc dang nhap thi dung cai nay (vd /merge)
export const requireUser = (req, res, next) => {
  if (!req.cartOwner || req.cartOwner.type !== 'user') {
    return res.status(401).json({ success: false, message: 'Sign in required' });
  }
  next();
};
