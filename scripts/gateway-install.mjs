import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

const SERVICE_DIRS = {
  auth: 'services/auth-service',
  catalog: 'services/catalog-service',
  search: 'services/search-service',
  cart: 'services/cart-service',
  order: 'services/order-service',
  payment: 'services/payment-service',
  review: 'services/review-service',
  notification: 'services/notification-service',
  inventory: 'services/inventory-service',
};

const selected = (process.env.GATEWAY_SERVICES || Object.keys(SERVICE_DIRS).join(','))
  .split(',')
  .map((s) => s.trim().toLowerCase())
  .filter((name) => Boolean(SERVICE_DIRS[name]));

const targets = selected.length > 0 ? selected : Object.keys(SERVICE_DIRS);

for (const name of targets) {
  const dir = path.join(ROOT_DIR, SERVICE_DIRS[name]);
  console.log(`[gateway-install] Installing production dependencies for ${name}-service...`);
  execSync('npm install --omit=dev --no-audit --no-fund', { cwd: dir, stdio: 'inherit' });
}

console.log(`[gateway-install] Done (${targets.join(', ')}).`);
