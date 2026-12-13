// tao index Atlas Search tu file config/atlas-search-index.json
// chay 1 lan: npm run create-index (co roi thi update lai definition)
import { readFileSync } from 'node:fs';
import { getProductsCollection } from '../config/mongo.js';

const config = JSON.parse(readFileSync(new URL('../config/atlas-search-index.json', import.meta.url)));
// cho phep doi ten index bang env
const name = process.env.ATLAS_SEARCH_INDEX || config.name;

try {
  const col = await getProductsCollection();
  const existing = await col.listSearchIndexes(name).toArray();

  if (existing.length > 0) {
    await col.updateSearchIndex(name, config.definition);
    console.log(`Da update index ${name}, Atlas se build lai trong vai phut`);
  } else {
    await col.createSearchIndex({ name, definition: config.definition });
    console.log(`Da tao index ${name}, doi vai phut cho Atlas build xong`);
  }
  process.exit(0);
} catch (err) {
  console.error('Tao index loi:', err.message);
  process.exit(1);
}
