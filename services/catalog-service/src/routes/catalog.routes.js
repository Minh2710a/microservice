import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { asyncRoute, authenticate, roles, HttpError } from '../middleware/http.js';
import { id, categoryInput, productInput, skuInput, sellerInput, offerInput, uniqueKeys, validateSpecs, variantKey, specFilter } from '../services/validation.js';
import { productCacheKey } from '../services/cache.js';
import { rankOffers } from '../services/buybox.js';

export function catalogRoutes({ db, redis, env, cache, media, writeLimiter }) {
  const router = Router();
  const auth = authenticate(env.JWT_ACCESS_SECRET);
  const admin = [auth, roles('admin'), writeLimiter];
  const seller = [auth, roles('seller'), writeLimiter];
  const mustFind = async (collection, _id) => {
    const doc = await db.collection(collection).findOne({ _id }, { maxTimeMS: 3000 });
    if (!doc) throw new HttpError(404, `${collection} not found`);
    return doc;
  };
  router.get('/health', asyncRoute(async (req, res) => {
    await Promise.all([db.command({ ping: 1 }), redis.ping()]);
    res.json({ success: true, service: 'catalog-service' });
  }));
  router.get('/categories', asyncRoute(async (req, res) => {
    const query = z.object({ parentId: id.optional(), rootId: id.optional() }).strict().parse(req.query);
    let filter = query.parentId ? { parentId: query.parentId } : {};
    if (query.rootId) {
      const root = await mustFind('categories', query.rootId);
      filter = { path: { $regex: `^${root.path}` } };
    }
    res.json({ success: true, categories: await db.collection('categories').find(filter).sort({ path: 1 }).limit(1000).maxTimeMS(3000).toArray() });
  }));
  router.post('/categories', ...admin, asyncRoute(async (req, res) => {
    const input = categoryInput.parse(req.body);
    uniqueKeys(input.attributeDefinitions);
    const parent = input.parentId ? await mustFind('categories', input.parentId) : null;
    if (parent && parent.depth >= 10) throw new HttpError(400, 'Maximum category depth is 10');
    const _id = randomUUID();
    const category = { _id, ...input, depth: parent ? parent.depth + 1 : 0, path: `${parent?.path || ','}${_id},` };
    await db.collection('categories').insertOne(category);
    res.status(201).json({ success: true, category });
  }));
  router.get('/products', asyncRoute(async (req, res) => {
    const query = z.object({
      categoryId: id.optional(), q: z.string().trim().min(1).max(100).optional(),
      specs: z.string().max(4000).optional(), page: z.coerce.number().int().min(1).max(1000).default(1),
      limit: z.coerce.number().int().min(1).max(50).default(12),
    }).strict().parse(req.query);
    const filter = { status: 'active', ...specFilter(query.specs) };
    if (query.categoryId) {
      const category = await mustFind('categories', query.categoryId);
      filter.categoryPath = { $regex: `^${category.path}` };
    }
    if (query.q) filter.$text = { $search: query.q };
    // categoryPath is denormalized onto each SPU: this finds all descendants with no recursive lookup.
    const products = await db.collection('products').find(filter).project({ description: 0 })
      .sort({ createdAt: -1, _id: 1 }).skip((query.page - 1) * query.limit).limit(query.limit).maxTimeMS(3000).toArray();
    res.json({ success: true, products, page: query.page, limit: query.limit });
  }));
  router.post('/products', ...admin, asyncRoute(async (req, res) => {
    const input = productInput.parse(req.body);
    const category = await mustFind('categories', input.categoryId);
    uniqueKeys(input.variationAxes);
    for (const axis of input.variationAxes) if (new Set(axis.values).size !== axis.values.length) throw new HttpError(400, 'Duplicate variation value');
    const product = { ...input, _id: randomUUID(), categoryPath: category.path,
      specs: validateSpecs(category.attributeDefinitions, input.specs), media: [], createdAt: new Date(), updatedAt: new Date() };
    await db.collection('products').insertOne(product);
    res.status(201).json({ success: true, product });
  }));
  router.get('/products/:id', asyncRoute(async (req, res) => {
    const productId = id.parse(req.params.id);
    const product = await cache.get(productCacheKey(productId), async () => {
      const products = await db.collection('products').aggregate([
        { $match: { _id: productId, status: 'active' } },
        { $lookup: { from: 'skus', localField: '_id', foreignField: 'spuId', as: 'skus', pipeline: [
          { $lookup: { from: 'offers', localField: '_id', foreignField: 'skuId', as: 'offers', pipeline: [
            { $lookup: { from: 'sellers', localField: 'sellerId', foreignField: '_id', as: 'seller', pipeline: [{ $project: { name: 1, reputation: 1, active: 1 } }] } },
            { $unwind: '$seller' },
          ] } },
        ] } },
      ], { maxTimeMS: 5000 }).toArray();
      if (!products[0]) throw new HttpError(404, 'Product not found');
      for (const sku of products[0].skus) {
        sku.offers = rankOffers(sku.offers, env.CATALOG_CURRENCY);
        sku.buyBox = sku.offers[0] || null;
      }
      return products[0];
    });
    res.json({ success: true, product });
  }));
  router.patch('/products/:id', ...admin, asyncRoute(async (req, res) => {
    const productId = id.parse(req.params.id);
    const input = productInput.pick({ name: true, brand: true, description: true, specs: true, status: true }).partial().parse(req.body);
    const product = await mustFind('products', productId);
    if (input.specs) {
      const category = await mustFind('categories', product.categoryId);
      input.specs = validateSpecs(category.attributeDefinitions, input.specs);
    }
    await db.collection('products').updateOne({ _id: productId }, { $set: { ...input, updatedAt: new Date() } });
    await cache.invalidate(productId);
    res.json({ success: true });
  }));
  router.delete('/products/:id', ...admin, asyncRoute(async (req, res) => {
    const productId = id.parse(req.params.id);
    await mustFind('products', productId);
    await Promise.all([
      db.collection('offers').deleteMany({ spuId: productId }),
      db.collection('skus').deleteMany({ spuId: productId }),
      db.collection('products').deleteOne({ _id: productId }),
    ]);
    await cache.invalidate(productId);
    res.json({ success: true, deletedId: productId });
  }));
  router.post('/products/:id/skus', ...admin, asyncRoute(async (req, res) => {
    const spuId = id.parse(req.params.id);
    const input = skuInput.parse(req.body);
    const product = await mustFind('products', spuId);
    const sku = { _id: randomUUID(), spuId, ...input, variantKey: variantKey(product.variationAxes, input.attributes), currency: env.CATALOG_CURRENCY };
    await db.collection('skus').insertOne(sku);
    await cache.invalidate(spuId);
    res.status(201).json({ success: true, sku });
  }));
  // Only administrators can approve seller accounts or change reputation.
  router.put('/sellers/:userId', ...admin, asyncRoute(async (req, res) => {
    const userId = z.string().min(1).max(100).parse(req.params.userId);
    const input = sellerInput.omit({ userId: true }).parse(req.body);
    await db.collection('sellers').updateOne({ _id: userId }, { $set: { ...input, updatedAt: new Date() } }, { upsert: true });
    const productIds = await db.collection('offers').distinct('spuId', { sellerId: userId });
    for (const productId of productIds) await cache.invalidate(productId);
    res.json({ success: true });
  }));
  router.put('/skus/:id/offer', ...seller, asyncRoute(async (req, res) => {
    const skuId = id.parse(req.params.id);
    const input = offerInput.parse(req.body);
    const profile = await mustFind('sellers', req.user.userId);
    if (!profile.active) throw new HttpError(403, 'Seller account is inactive');
    const sku = await mustFind('skus', skuId);
    const sellerId = req.user.userId;
    await db.collection('offers').updateOne({ skuId, sellerId }, {
      $set: { ...input, currency: sku.currency, spuId: sku.spuId, updatedAt: new Date() }, $setOnInsert: { _id: randomUUID() },
    }, { upsert: true });
    await cache.invalidate(sku.spuId);
    res.json({ success: true });
  }));
  router.post('/products/:id/uploads', ...admin, asyncRoute(async (req, res) => {
    res.json({ success: true, ...await media.presign(id.parse(req.params.id), req.user.userId, req.body) });
  }));
  router.post('/products/:id/media', ...admin, asyncRoute(async (req, res) => {
    res.json({ success: true, media: await media.confirm(id.parse(req.params.id), req.user.userId, req.body) });
  }));
  return router;
}
