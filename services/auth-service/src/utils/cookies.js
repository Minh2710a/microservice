// 7 days in milliseconds
export const COOKIE_MAX_AGE = 7 * 24 * 60 * 60 * 1000;

const isProduction = () => process.env.NODE_ENV === 'production';

// Cookie settings for refresh token
export const getCookieOptions = () => ({
  httpOnly: true,
  secure: isProduction(), // Set true in production (HTTPS)
  sameSite: isProduction() ? 'none' : 'lax',
  maxAge: COOKIE_MAX_AGE,
  path: '/',
});

// Cookie settings for clearing cookies immediately
export const getClearCookieOptions = () => ({
  httpOnly: true,
  secure: isProduction(),
  sameSite: isProduction() ? 'none' : 'lax',
  path: '/',
  expires: new Date(0),
  maxAge: 0,
});

/** Set the httpOnly refresh cookie + the readable session indicator cookie. */
export const setAuthCookies = (res, refreshToken) => {
  res.cookie('refreshToken', refreshToken, getCookieOptions());

  // Also set a readable session indicator cookie for frontend Next.js middleware detection
  res.cookie('auth_session', '1', {
    maxAge: COOKIE_MAX_AGE,
    path: '/',
    sameSite: isProduction() ? 'none' : 'lax',
    secure: isProduction(),
  });
};

/** Explicitly delete both cookies by sending maxAge: 0 and past expires. */
export const clearAuthCookies = (res) => {
  const clearOpts = getClearCookieOptions();
  res.cookie('refreshToken', '', clearOpts);
  res.cookie('auth_session', '', { ...clearOpts, httpOnly: false });
};

