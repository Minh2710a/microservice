import test from 'node:test';
import assert from 'node:assert/strict';
import { S3Client, HeadObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { createMedia } from '../src/services/media.js';
function fixture() {
 const tickets=new Map(); const writes=[]; const invalidations=[];
 const db={collection(name){return {
  async findOne(query){if(name==='products') return {_id:query._id};const row=tickets.get(query._id);return row && row.productId===query.productId && row.ownerId===query.ownerId?row:null;},
  async insertOne(row){tickets.set(row._id,row);},
  async updateOne(query,update){writes.push({query,update});return {matchedCount:1};},
  async deleteOne(query){tickets.delete(query._id);},
 };}};
 const env={R2_ACCOUNT_ID:'test-account',R2_ACCESS_KEY_ID:'test-access-key',R2_SECRET_ACCESS_KEY:'test-secret',R2_BUCKET:'test-bucket',R2_PUBLIC_BASE_URL:'https://media.example.com'};
 return {media:createMedia(env,db,{async invalidate(id){invalidations.push(id);}}),tickets,writes,invalidations};
}
test('R2 signs a 60-second URL with content type, verifies owner and only saves issued object URL',async t=>{
 const f=fixture();
 const signed=await f.media.presign('product','admin',{contentType:'image/jpeg',size:123});
 const url=new URL(signed.uploadUrl);
 assert.equal(url.searchParams.get('X-Amz-Expires'),'60');
 assert.ok(url.searchParams.get('X-Amz-SignedHeaders').includes('content-type'));
 assert.equal(signed.headers['Content-Type'],'image/jpeg');
 const ticket=f.tickets.get(signed.ticketId);
 t.mock.method(S3Client.prototype,'send',async command=>{
   assert.ok(command instanceof HeadObjectCommand);
   assert.equal(command.input.Key,ticket.key);
   return {ContentLength:123,ContentType:'image/jpeg',Metadata:{ticket:signed.ticketId}};
 });
 await assert.rejects(f.media.confirm('product','another-admin',{ticketId:signed.ticketId}),e=>e.status===404);
 await assert.rejects(f.media.confirm('product','admin',{ticketId:signed.ticketId,url:'https://attacker.example'}),e=>e.name==='ZodError');
 const result=await f.media.confirm('product','admin',{ticketId:signed.ticketId});
 assert.equal(result.url,`https://media.example.com/${ticket.key}`);
 assert.equal(f.writes.length,1);assert.deepEqual(f.invalidations,['product']);
});
test('R2 rejects and deletes mismatched uploaded data before saving media',async t=>{
 const f=fixture();const signed=await f.media.presign('product','admin',{contentType:'image/png',size:123});
 let deleted=false;
 t.mock.method(S3Client.prototype,'send',async command=>{
  if(command instanceof DeleteObjectCommand){deleted=true;return {};}
  return {ContentLength:999999,ContentType:'image/png',Metadata:{ticket:signed.ticketId}};
 });
 await assert.rejects(f.media.confirm('product','admin',{ticketId:signed.ticketId}),e=>e.status===400);
 assert.equal(deleted,true);assert.equal(f.writes.length,0);assert.equal(f.tickets.size,0);
});
test('R2 is optional at startup and rejects unsupported content types',async()=>{
 const f=fixture();
 await assert.rejects(f.media.presign('product','admin',{contentType:'image/svg+xml',size:123}),e=>e.name==='ZodError');
 const missing=createMedia({},null,null);
 await assert.rejects(missing.presign('p','u',{}),e=>e.status===503);
});
