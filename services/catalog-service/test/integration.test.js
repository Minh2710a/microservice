import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { MongoClient } from 'mongodb';
import Redis from 'ioredis';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app.js';
import { createCache, productCacheKey } from '../src/services/cache.js';
const enabled = process.env.CATALOG_INTEGRATION === '1';
test('Real MongoDB + Redis: API, authorization, variants, Buy Box, invalidation, stampede', { skip: !enabled, timeout: 90000 }, async t => {
 const mongo = new MongoClient(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017', {serverSelectionTimeoutMS:5000});
 const redis = new Redis(process.env.UPSTASH_REDIS_URL || 'redis://127.0.0.1:6379', {maxRetriesPerRequest:1,connectTimeout:3000});
 const db = mongo.db(`catalog_test_${randomUUID().replaceAll('-','')}`);
 const prefix = `catalog-test:${randomUUID()}`;
 const cache = createCache(redis);
 const secret = 'integration-test-secret-at-least-32-characters';
 const token = (role, userId = role) => jwt.sign({ userId, role },secret,{expiresIn:'5m'});
 const env = { JWT_ACCESS_SECRET:secret, CLIENT_URL:'http://localhost:3000', CATALOG_CURRENCY:'USD' };
 const app = createApp({db,redis,env,cache,media:{presign(){throw new Error('R2 not used in this suite');}}});
 const api = (method,path,role,body,userId) => {
   const req=request(app)[method](`/api/catalog${path}`);
   if(role) req.set('Authorization',`Bearer ${token(role,userId)}`);
   return body===undefined?req:req.send(body);
 };
 let productId;
 try {
  await mongo.connect(); await redis.ping();
  await db.collection('categories').createIndex({parentId:1,name:1},{unique:true});
  await db.collection('skus').createIndex({spuId:1,variantKey:1},{unique:true});
  await db.collection('skus').createIndex({barcode:1},{unique:true});
  await db.collection('offers').createIndex({skuId:1,sellerId:1},{unique:true});
  await t.test('401 versus 403 and signed role checks',async()=>{
   assert.equal((await api('post','/categories',null,{name:'x'})).status,401);
   assert.equal((await api('post','/categories','customer',{name:'x'})).status,403);
   const forged=jwt.sign({userId:'x',role:'admin'},'wrong-secret');
   assert.equal((await request(app).post('/api/catalog/categories').set('Authorization',`Bearer ${forged}`).send({name:'x'})).status,401);
  });
  const root=(await api('post','/categories','admin',{name:'Electronics'})).body.category;
  const leaf=(await api('post','/categories','admin',{name:'Phones',parentId:root._id,attributeDefinitions:[{key:'ram',type:'number',unit:'GB',required:true}]})).body.category;
  await t.test('Materialized path and category validation', async()=>{
   assert.equal(leaf.path,`${root.path}${leaf._id},`);
   assert.equal((await api('post','/categories','admin',{name:'Phones',parentId:root._id})).status,409);
   assert.equal((await api('post','/products','admin',{name:'phone',brand:'demo',categoryId:leaf._id,specs:[{key:'ram',value:'8'}]})).status,400);
  });
  const p=await api('post','/products','admin',{name:'Phone',brand:'Demo',categoryId:leaf._id,specs:[{key:'ram',value:8}],variationAxes:[{key:'color',values:['Black','White']}]});
  assert.equal(p.status,201); productId=p.body.product._id;
  const skuResponse=await api('post',`/products/${productId}/skus`,'admin',{barcode:'BLACK',attributes:[{key:'color',value:'Black'}]});
  assert.equal(skuResponse.status,201); const skuId=skuResponse.body.sku._id;
  await t.test('Duplicate SKU and invalid combinations',async()=>{
   assert.equal((await api('post',`/products/${productId}/skus`,'admin',{barcode:'ANOTHER',attributes:[{key:'color',value:'Black'}]})).status,409);
   assert.equal((await api('post',`/products/${productId}/skus`,'admin',{barcode:'RED',attributes:[{key:'color',value:'Red'}]})).status,400);
  });
  await t.test('Descendant product search and attribute range filters',async()=>{
   const result=await api('get',`/products?categoryId=${root._id}&specs=${encodeURIComponent('{"ram":{"min":8}}')}`);
   assert.equal(result.status,200); assert.equal(result.body.products[0]._id,productId);
   const absent=await api('get',`/products?specs=${encodeURIComponent('{"ram":{"min":16}}')}`);
   assert.equal(absent.body.products.length,0);
  });
  for (const seller of ['seller-a','seller-b']) assert.equal((await api('put',`/sellers/${seller}`,'admin',{name:seller,reputation:4.8,active:true})).status,200);
  const body={priceMinor:10000,shippingMinor:0,stock:20};
  assert.equal((await api('put',`/skus/${skuId}/offer`,'seller',body,'seller-a')).status,200);
  assert.equal((await api('put',`/skus/${skuId}/offer`,'seller',{...body,priceMinor:11000},'seller-b')).status,200);
  await t.test('Buy Box selects same-SKU offers; sellers cannot forge ownership or reputation',async()=>{
   const detail=await api('get',`/products/${productId}`);
   assert.equal(detail.status,200); assert.equal(detail.body.product.skus[0].buyBox.sellerId,'seller-a');
   assert.equal((await api('put',`/skus/${skuId}/offer`,'seller',{...body,sellerId:'seller-b'},'seller-a')).status,400);
   assert.equal((await api('put','/sellers/seller-a','seller',{name:'fake',reputation:5})).status,403);
  });
  await t.test('Stock, reputation and draft status invalidate cached details',async()=>{
   await api('put',`/skus/${skuId}/offer`,'seller',{...body,stock:0},'seller-a');
   let result=await api('get',`/products/${productId}`);
   assert.equal(result.body.product.skus[0].buyBox.sellerId,'seller-b');
   await api('put','/sellers/seller-b','admin',{name:'seller-b',reputation:4.8,active:false});
   result=await api('get',`/products/${productId}`);
   assert.equal(result.body.product.skus[0].buyBox,null);
   await api('patch',`/products/${productId}`,'admin',{status:'draft'});
   assert.equal((await api('get',`/products/${productId}`)).status,404);
  });
  await t.test('1,000 concurrent misses run one loader',async()=>{
   let loads=0;
   const values=await Promise.all(Array.from({length:1000},()=>cache.get(prefix,async()=>{loads++; await delay(100);return {fresh:true};})));
   assert.equal(loads,1); assert.equal(values.length,1000); assert.ok(values.every(v=>v.fresh));
  });
  await t.test('Invalidation fences off stale loaders',async()=>{
   const product=randomUUID(), key=productCacheKey(product); let calls=0, release;
   const blocked=new Promise(resolve=>{release=resolve;});
   const reader=cache.get(key,async()=>{calls++;if(calls===1){await blocked;return {version:1};}return {version:2};});
   while(calls===0) await delay(5);
   await cache.invalidate(product); release();
   assert.deepEqual(await reader,{version:2});
   assert.deepEqual(JSON.parse(await redis.get(key)),{version:2});
   await redis.del(key,`${key}:lock`);
  });
  await t.test('Lease expiry cannot publish stale data or delete another owner lock',async()=>{
   const short=createCache(redis,{lockMs:60,waitMs:1000}); const key=`${prefix}:expiry`; let release;
   const blocked=new Promise(resolve=>{release=resolve;});
   const old=short.get(key,async()=>{await blocked;return {version:1};});
   await delay(100);
   const fresh=await short.get(key,async()=>({version:2})); release();
   assert.deepEqual(fresh,{version:2});assert.deepEqual(await old,{version:2});
   await redis.del(key,`${key}:lock`);
  });
  await t.test('Redis outage never falls through to MongoDB loader',async()=>{
   let calls=0;
   const broken=createCache({async get(){throw new Error('offline');}});
   await assert.rejects(broken.get('x',async()=>{calls++;}),e=>e.status===503);
   assert.equal(calls,0);
  });
 } finally {
  await db.dropDatabase().catch(()=>{});
  await redis.del(prefix,`${prefix}:lock`).catch(()=>{});
  if(productId) await cache.invalidate(productId).catch(()=>{});
  await Promise.allSettled([mongo.close(),redis.quit()]);
 }
});
