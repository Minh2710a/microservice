import 'dotenv/config';
import { closeMongo } from '../config/mongo.js';
import { syncInventoryToMongo } from '../services/sync.service.js';

const urlArg = process.argv.find((arg) => arg.startsWith('--url='));
const inventoryApiUrl =
  (urlArg ? urlArg.slice('--url='.length) : '') ||
  process.env.INVENTORY_API_URL ||
  'http://localhost:4008';

const pruneStale = !process.argv.includes('--no-prune');

try {
  console.log(`[search-sync] Fetching SKUs from ${inventoryApiUrl}...`);
  const { syncedCount, deletedCount } = await syncInventoryToMongo({
    inventoryApiUrl,
    pruneStale,
  });
  console.log(`[search-sync] Synced ${syncedCount} SKUs into MongoDB (removed ${deletedCount} stale docs).`);
} catch (err) {
  console.error('[search-sync] Failed:', err.message);
  process.exitCode = 1;
} finally {
  await closeMongo();
}
