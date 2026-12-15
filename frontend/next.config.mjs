/** @type {import('next').NextConfig} */
const stripSlash = (url) => (url || '').replace(/\/+$/, '');

const nextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  async rewrites() {
    const auth = stripSlash(process.env.NEXT_PUBLIC_AUTH_API_URL || 'http://localhost:4001');
    const catalog = stripSlash(process.env.NEXT_PUBLIC_CATALOG_API_URL || 'http://localhost:4002');
    const search = stripSlash(process.env.NEXT_PUBLIC_SEARCH_API_URL || 'http://localhost:4003');
    const cart = stripSlash(process.env.NEXT_PUBLIC_CART_API_URL || 'http://localhost:4004');
    const order = stripSlash(process.env.NEXT_PUBLIC_ORDER_API_URL || 'http://localhost:4005');
    const review = stripSlash(process.env.NEXT_PUBLIC_REVIEW_API_URL || 'http://localhost:4006');
    const notification = stripSlash(process.env.NEXT_PUBLIC_NOTIFICATION_API_URL || 'http://localhost:4007');
    const inventory = stripSlash(process.env.NEXT_PUBLIC_INVENTORY_API_URL || 'http://localhost:4008');

    return [
      { source: '/api/auth/:path*', destination: `${auth}/api/auth/:path*` },
      { source: '/api/catalog/:path*', destination: `${catalog}/api/catalog/:path*` },
      { source: '/api/search/:path*', destination: `${search}/api/search/:path*` },
      { source: '/api/cart/:path*', destination: `${cart}/api/cart/:path*` },
      { source: '/api/orders/:path*', destination: `${order}/api/orders/:path*` },
      { source: '/api/reviews/:path*', destination: `${review}/api/reviews/:path*` },
      { source: '/api/notifications/:path*', destination: `${notification}/api/notifications/:path*` },
      { source: '/api/inventory/:path*', destination: `${inventory}/api/inventory/:path*` },
    ];
  },
};

export default nextConfig;
