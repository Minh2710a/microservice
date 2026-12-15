import { randomUUID } from 'node:crypto';
import { HttpError } from '../middleware/http.js';
const publish = `if redis.call('get',KEYS[2]) == ARGV[1] then
  redis.call('set',KEYS[1],ARGV[2],'EX',ARGV[3]); redis.call('del',KEYS[2]); return 1 end; return 0`;
const release = `if redis.call('get',KEYS[1]) == ARGV[1] then return redis.call('del',KEYS[1]) end; return 0`;
const invalidate = `redis.call('del',KEYS[1]); redis.call('del',KEYS[2]); return 1`;
export const productCacheKey = id => `catalog:product:{${id}}`;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
export function createCache(redis, { ttl = 60, lockMs = 10000, waitMs = 12000 } = {}) {
  // Redis is mandatory: on outage fail with 503, never fan out all waiters into MongoDB.
  return {
    async get(key, loader) {
      const deadline = Date.now() + waitMs;
      while (Date.now() < deadline) {
        let token;
        try {
          const hit = await redis.get(key);
          if (hit !== null) return JSON.parse(hit);
          const candidate = randomUUID();
          if (await redis.set(`${key}:lock`, candidate, 'PX', lockMs, 'NX') !== 'OK') {
            await pause(40 + Math.random() * 60); continue;
          }
          token = candidate;
          const secondHit = await redis.get(key);
          if (secondHit !== null) return JSON.parse(secondHit);
          const value = await loader();
          // Invalidators remove this lease, so a loader started before a write cannot repopulate stale data.
          const accepted = await redis.eval(publish, 2, key, `${key}:lock`, token, JSON.stringify(value), ttl);
          if (accepted === 1) return value;
        } catch (err) {
          if (err instanceof HttpError) throw err;
          throw new HttpError(503, 'Cache or data source temporarily unavailable');
        } finally {
          if (token) await redis.eval(release, 1, `${key}:lock`, token).catch(() => {});
        }
      }
      throw new HttpError(503, 'Catalog busy; retry shortly');
    },
    async invalidate(id) {
      const key = productCacheKey(id);
      try { await redis.eval(invalidate, 2, key, `${key}:lock`); }
      catch { throw new HttpError(503, 'Write stored, but cache invalidation failed; retry shortly'); }
    },
  };
}
