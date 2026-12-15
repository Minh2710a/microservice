import { randomUUID } from 'crypto';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import dotenv from 'dotenv';

dotenv.config();

/**
 * Cloudflare R2 presigned uploads: the browser PUTs the photo straight to R2, so the image bytes
 * never travel through this Express server. Without R2 configuration reviewers paste image links.
 */
export const ALLOWED_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const EXPIRES_SECONDS = 60;

const cfg = () => ({
  accountId: process.env.R2_ACCOUNT_ID,
  accessKeyId: process.env.R2_ACCESS_KEY_ID,
  secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  bucket: process.env.R2_BUCKET,
  publicUrl: (process.env.R2_PUBLIC_URL || '').replace(/\/+$/, ''),
});

export const r2Enabled = () => {
  const c = cfg();
  return Boolean(c.accountId && c.accessKeyId && c.secretAccessKey && c.bucket && c.publicUrl);
};

let client = null;
const getClient = () => {
  if (!client) {
    const c = cfg();
    client = new S3Client({
      region: 'auto',
      endpoint: `https://${c.accountId}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey },
      // R2 does not understand the SDK's newer default checksum headers on presigned URLs
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });
  }
  return client;
};

/** @returns {Promise<{upload_url:string, public_url:string, key:string, expires_in:number}>} */
export const createUploadUrl = async ({ userId, contentType }) => {
  const c = cfg();
  const now = new Date();
  const key = `reviews/${userId}/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${randomUUID()}.${ALLOWED_TYPES[contentType]}`;

  const uploadUrl = await getSignedUrl(
    getClient(),
    new PutObjectCommand({ Bucket: c.bucket, Key: key, ContentType: contentType }),
    { expiresIn: EXPIRES_SECONDS }
  );
  return { upload_url: uploadUrl, public_url: `${c.publicUrl}/${key}`, key, expires_in: EXPIRES_SECONDS };
};

/** Photo links are only accepted from our R2 domain when R2 is on; otherwise any https image link. */
export const isAcceptableMediaUrl = (value) => {
  if (typeof value !== 'string' || value.length > 500) return false;
  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  return r2Enabled() ? value.startsWith(`${cfg().publicUrl}/`) : true;
};
