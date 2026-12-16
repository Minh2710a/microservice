import { env } from './config/env.js';
import { db, redis, mongo, connect, indexes } from './config/db.js';
import { createCache } from './services/cache.js';
import { createMedia } from './services/media.js';
import { createApp } from './app.js';
import { runCatalogSeed } from './scripts/seed.js';
try {
  await connect();
  await indexes();
  const productCount = await db.collection('products').countDocuments();
  if (productCount < 10) {
    console.log(`[catalog-service] Found ${productCount} product(s) — auto-seeding unified catalog...`);
    await runCatalogSeed(db, redis, env);
  }
  const cache = createCache(redis, { ttl: env.CACHE_TTL_SECONDS });
  const media = createMedia(env, db, cache);
  const app = createApp({ db, redis, env, cache, media });
  const server = app.listen(env.PORT, () => console.log(`catalog-service http://localhost:${env.PORT}`));
  let closing = false;
  async function shutdown() {
    if (closing) return;
    closing = true;
    server.close(async () => { await Promise.allSettled([mongo.close(), redis.quit()]); process.exit(0); });
    setTimeout(() => process.exit(1), 10000).unref();
  }
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
} catch (err) {
  console.error('Catalog startup failed:', err.name);
  await Promise.allSettled([mongo.close(), redis.quit()]);
  process.exit(1);
}
