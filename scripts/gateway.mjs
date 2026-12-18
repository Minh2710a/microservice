import http from 'node:http';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

const SERVICES = {
  auth: { dir: 'services/auth-service', port: 4001, prefixes: ['/api/auth'] },
  catalog: { dir: 'services/catalog-service', port: 4002, prefixes: ['/api/catalog'] },
  search: { dir: 'services/search-service', port: 4003, prefixes: ['/api/search'] },
  cart: { dir: 'services/cart-service', port: 4004, prefixes: ['/api/cart'] },
  order: { dir: 'services/order-service', port: 4005, prefixes: ['/api/orders'] },
  review: { dir: 'services/review-service', port: 4006, prefixes: ['/api/reviews'] },
  notification: {
    dir: 'services/notification-service',
    port: 4007,
    prefixes: ['/api/notifications', '/internal/events'],
  },
  inventory: { dir: 'services/inventory-service', port: 4008, prefixes: ['/api/inventory'] },
  payment: { dir: 'services/payment-service', port: 4009, prefixes: ['/api/payments', '/amazon-clone/checkout/payment'] },
};

const rawList = (process.env.GATEWAY_SERVICES || Object.keys(SERVICES).join(','))
  .split(',')
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);

const enabledNames = rawList.filter((name) => {
  if (!SERVICES[name]) {
    console.warn(`[gateway] Unknown service "${name}" in GATEWAY_SERVICES, skipping.`);
    return false;
  }
  return true;
});

if (enabledNames.length === 0) {
  console.error('[gateway] No valid services selected in GATEWAY_SERVICES.');
  process.exit(1);
}

const PORT = Number(process.env.PORT) || 8080;
const children = new Map();
let shuttingDown = false;

const startChild = (name) => {
  const svc = SERVICES[name];
  const cwd = path.join(ROOT_DIR, svc.dir);

  const svcOverrides = {
    ...(name === 'catalog' ? { MONGODB_DB: process.env.CATALOG_MONGODB_DB || 'amazon_catalog' } : {}),
    ...(name === 'search' ? { MONGODB_DB: process.env.SEARCH_MONGODB_DB || 'catalog' } : {}),
    ...(name === 'review' ? { MONGODB_DB: process.env.REVIEW_MONGODB_DB || 'amazon_clone' } : {}),
    ...(name === 'inventory' ? { GRPC_PORT: process.env.INVENTORY_GRPC_PORT || '50054' } : {}),
    ...(name === 'payment' && process.env.PAYMENT_NODE_ENV ? { NODE_ENV: process.env.PAYMENT_NODE_ENV } : {}),
    ...(name === 'order'
      ? {
          GRPC_PORT: process.env.ORDER_GRPC_PORT || '50055',
          ...(process.env.ORDER_NODE_ENV ? { NODE_ENV: process.env.ORDER_NODE_ENV } : {}),
        }
      : {}),
  };

  const childEnv = {
    ...process.env,
    PORT: String(svc.port),
    TRUST_PROXY: process.env.TRUST_PROXY || '1',
    // Default internal URLs for co-located services; explicit env vars still win
    INVENTORY_GRPC_URL: process.env.INVENTORY_GRPC_URL || '127.0.0.1:50054',
    ORDER_GRPC_URL: process.env.ORDER_GRPC_URL || '127.0.0.1:50055',
    PAYMENT_SERVICE_URL: process.env.PAYMENT_SERVICE_URL || 'http://127.0.0.1:4009',
    ORDER_SERVICE_URL: process.env.ORDER_SERVICE_URL || 'http://127.0.0.1:4005',
    NOTIFICATION_SERVICE_URL: process.env.NOTIFICATION_SERVICE_URL || 'http://127.0.0.1:4007',
    ...svcOverrides,
  };

  console.log(`[gateway] Starting ${name}-service on internal port ${svc.port}...`);
  const child = spawn(process.execPath, ['src/index.js'], {
    cwd,
    env: childEnv,
    stdio: 'inherit',
  });

  children.set(name, child);

  child.on('exit', (code, signal) => {
    children.delete(name);
    if (shuttingDown) return;
    console.error(`[gateway] ${name}-service exited (code=${code}, signal=${signal}). Restarting in 5s...`);
    setTimeout(() => {
      if (!shuttingDown) startChild(name);
    }, 5000).unref();
  });
};

for (const name of enabledNames) {
  startChild(name);
}

const findTarget = (urlPath) => {
  // Optional per-service health check: /health/cart -> /health on cart-service
  if (urlPath.startsWith('/health/')) {
    const svcName = urlPath.slice('/health/'.length).split('/')[0];
    if (enabledNames.includes(svcName)) {
      return { name: svcName, port: SERVICES[svcName].port, rewritePath: '/health' };
    }
  }

  for (const name of enabledNames) {
    const svc = SERVICES[name];
    for (const prefix of svc.prefixes) {
      if (urlPath === prefix || urlPath.startsWith(`${prefix}/`) || urlPath.startsWith(`${prefix}?`)) {
        return { name, port: svc.port, rewritePath: null };
      }
    }
  }
  return null;
};

const server = http.createServer((req, res) => {
  const url = req.url || '/';
  const pathname = url.split('?')[0];

  if (pathname === '/' || pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        status: 'healthy',
        gateway: true,
        services: enabledNames,
        running: Array.from(children.keys()),
        timestamp: new Date().toISOString(),
      })
    );
    return;
  }

  const target = findTarget(url);
  if (!target) {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        success: false,
        message: `Gateway: no enabled service handles ${req.method} ${pathname}`,
        enabledServices: enabledNames,
      })
    );
    return;
  }

  const proxyReq = http.request(
    {
      hostname: '127.0.0.1',
      port: target.port,
      path: target.rewritePath || url,
      method: req.method,
      headers: {
        ...req.headers,
        host: `127.0.0.1:${target.port}`,
      },
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res);
    }
  );

  // Keep SSE streams open indefinitely
  proxyReq.setTimeout(0);

  proxyReq.on('error', (err) => {
    console.error(`[gateway] Proxy error -> ${target.name} (:${target.port}):`, err.message);
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'application/json' });
    }
    if (!res.writableEnded) {
      res.end(JSON.stringify({ success: false, message: `${target.name}-service is starting or unavailable` }));
    }
  });

  res.on('close', () => {
    if (!res.writableFinished && !proxyReq.destroyed) {
      proxyReq.destroy();
    }
  });

  req.pipe(proxyReq);
});

server.requestTimeout = 0;

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[gateway] Listening on :${PORT} -> services: [${enabledNames.join(', ')}]`);
});

const shutdown = () => {
  if (shuttingDown) return;
  shuttingDown = true;
  server.close();
  for (const child of children.values()) {
    child.kill('SIGTERM');
  }
  setTimeout(() => process.exit(0), 2000).unref();
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
