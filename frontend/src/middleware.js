import { NextResponse } from 'next/server';

/**
 * Next.js Middleware for protecting routes:
 * - Redirect unauthenticated users away from /orders, /checkout and /account to /signin?redirect=...
 */
export function middleware(request) {
  const { pathname, search } = request.nextUrl;

  // Check for presence of valid auth session
  const authSession = request.cookies.get('auth_session')?.value;
  const refreshToken = request.cookies.get('refreshToken')?.value;

  const isAuthenticated = Boolean(
    (authSession && authSession === '1') ||
    (refreshToken && refreshToken.length > 20)
  );

  const isProtectedRoute =
    pathname.startsWith('/orders') ||
    pathname.startsWith('/checkout') ||
    pathname.startsWith('/account') ||
    pathname.startsWith('/seller');

  // If user is not authenticated and tries to access protected pages
  if (isProtectedRoute && !isAuthenticated) {
    const redirectUrl = new URL('/signin', request.url);
    const returnPath = pathname + (search || '');
    redirectUrl.searchParams.set('redirect', returnPath);
    return NextResponse.redirect(redirectUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/orders/:path*',
    '/checkout/:path*',
    '/account/:path*',
    '/seller/:path*',
  ],
};
