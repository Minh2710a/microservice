import test from 'node:test';
import assert from 'node:assert/strict';
import { rankOffers } from '../src/services/buybox.js';
import { validateSpecs, variantKey, specFilter, productInput, offerInput } from '../src/services/validation.js';
const offer = (sellerId, changes = {}) => ({ _id: sellerId, sellerId, active: true, priceMinor: 10000, shippingMinor: 0, stock: 20, currency: 'USD', seller: { active: true, reputation: 5 }, ...changes });
test('Buy Box excludes unavailable, inactive and wrong-currency offers', () => {
 const result = rankOffers([offer('ok'), offer('empty',{stock:0}), offer('inactive',{active:false}), offer('suspended',{seller:{active:false,reputation:5}}), offer('eur',{currency:'EUR'})], 'USD');
 assert.deepEqual(result.map(x=>x.sellerId), ['ok']);
});
test('Buy Box includes shipping and deterministic tie breaking', () => {
 const result = rankOffers([offer('b'),offer('a'),offer('shipping',{priceMinor:9000,shippingMinor:2000})], 'USD');
 assert.equal(result[0].sellerId, 'a'); assert.equal(result.at(-1).sellerId,'shipping'); assert.equal(result[0].totalMinor,10000);
});
test('Buy Box handles zero price and an empty set', () => {
 assert.equal(rankOffers([offer('free',{priceMinor:0})],'USD')[0].score,1);
 assert.deepEqual(rankOffers([],'USD'),[]);
});
test('Stock and trusted reputation affect the winner', () => {
 assert.equal(rankOffers([offer('cheaper',{priceMinor:9900, stock:1, seller:{active:true,reputation:1}}),offer('trusted')],'USD')[0].sellerId,'trusted');
});
test('Category specs enforce required fields, type, unique keys, allowed fields', () => {
 const defs=[{key:'ram', type:'number', required:true, unit:'GB'}];
 assert.deepEqual(validateSpecs(defs,[{key:'ram',value:16}]),[{key:'ram',value:16,unit:'GB'}]);
 for(const input of [[],[{key:'ram',value:'16'}],[{key:'ram',value:16},{key:'ram',value:32}],[{key:'ram',value:16},{key:'foo',value:1}]]) assert.throws(()=>validateSpecs(defs,input));
});
test('Canonical variant combinations reject invalid or missing dimensions', () => {
 const axes=[{key:'color',values:['Black']},{key:'size',values:['M']}];
 const attrs=[{key:'color',value:'Black'},{key:'size',value:'M'}];
 assert.equal(variantKey(axes,attrs),variantKey(axes,[...attrs].reverse()));
 assert.throws(()=>variantKey(axes,attrs.slice(0,1)));
 assert.throws(()=>variantKey(axes,[attrs[0],{key:'size',value:'L'}]));
});
test('Spec filters use elemMatch to correlate key and value and reject operators', () => {
 assert.deepEqual(specFilter('{"ram":{"min":16,"max":32}}'),{specs:{$all:[{$elemMatch:{key:'ram',value:{$gte:16,$lte:32}}}]}});
 for (const input of ['{bad','{"$where":"x"}','{"ram":{"$gt":1}}','{"ram":{"min":32,"max":16}}']) assert.throws(()=>specFilter(input));
});
test('Write schemas forbid role/reputation injection, negative amounts, fractional cents', () => {
 assert.throws(()=>offerInput.parse({priceMinor:1.5,shippingMinor:0,stock:1}));
 assert.throws(()=>offerInput.parse({priceMinor:1,shippingMinor:-1,stock:1}));
 assert.throws(()=>offerInput.parse({priceMinor:1,shippingMinor:0,stock:1,reputation:5}));
 assert.throws(()=>productInput.parse({name:'x',brand:'x',categoryId:'bad',role:'admin'}));
});
