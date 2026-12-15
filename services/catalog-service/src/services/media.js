import { randomUUID } from 'node:crypto';
import { S3Client, PutObjectCommand, HeadObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { z } from 'zod';
import { HttpError } from '../middleware/http.js';
const types = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/webm': 'webm' };
export const uploadInput = z.object({ contentType: z.enum(Object.keys(types)), size: z.number().int().positive().max(50 * 1024 * 1024) }).strict();
export function createMedia(env, db, cache) {
  const configured = env.R2_ACCOUNT_ID && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY && env.R2_BUCKET && env.R2_PUBLIC_BASE_URL;
  const s3 = configured ? new S3Client({
    region: 'auto', endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY },
    requestChecksumCalculation: 'WHEN_REQUIRED',
  }) : null;
  const ready = () => { if (!s3) throw new HttpError(503, 'Configure R2 credentials and public base URL first'); };
  return {
    async presign(productId, ownerId, body) {
      ready();
      const input = uploadInput.parse(body);
      if (!await db.collection('products').findOne({ _id: productId })) throw new HttpError(404, 'Product not found');
      const ticketId = randomUUID();
      const key = `catalog/${productId}/${ticketId}.${types[input.contentType]}`;
      const uploadUrl = await getSignedUrl(s3, new PutObjectCommand({
        Bucket: env.R2_BUCKET, Key: key, ContentType: input.contentType,
        // Sign object metadata to bind the ticket to this upload.
        Metadata: { ticket: ticketId },
      }), { expiresIn: 60, signableHeaders: new Set(['content-type']) });
      await db.collection('uploads').insertOne({ _id: ticketId, productId, ownerId, key, ...input, expiresAt: new Date(Date.now() + 10 * 60000) });
      return { ticketId, uploadUrl, expiresIn: 60, headers: { 'Content-Type': input.contentType } };
    },
    async confirm(productId, ownerId, body) {
      ready();
      const { ticketId } = z.object({ ticketId: z.string().uuid() }).strict().parse(body);
      const ticket = await db.collection('uploads').findOne({ _id: ticketId, productId, ownerId, expiresAt: { $gt: new Date() } });
      if (!ticket) throw new HttpError(404, 'Upload ticket missing or expired');
      let head;
      try { head = await s3.send(new HeadObjectCommand({ Bucket: env.R2_BUCKET, Key: ticket.key })); }
      catch (err) {
        if (err.$metadata?.httpStatusCode === 404) throw new HttpError(400, 'Upload the file before confirming');
        throw err;
      }
      if (head.ContentLength !== ticket.size || head.ContentType !== ticket.contentType || head.Metadata?.ticket !== ticketId) {
        await s3.send(new DeleteObjectCommand({ Bucket: env.R2_BUCKET, Key: ticket.key }));
        await db.collection('uploads').deleteOne({ _id: ticketId });
        throw new HttpError(400, 'Uploaded file size or type does not match ticket');
      }
      const media = { key: ticket.key, url: `${env.R2_PUBLIC_BASE_URL.replace(/\/$/, '')}/${ticket.key}`, type: ticket.contentType };
      const result = await db.collection('products').updateOne({ _id: productId }, { $addToSet: { media }, $set: { updatedAt: new Date() } });
      if (!result.matchedCount) throw new HttpError(404, 'Product not found');
      await cache.invalidate(productId);
      // Ticket retained until TTL for safe retries; addToSet prevents duplicate media entries.
      return media;
    },
  };
}
