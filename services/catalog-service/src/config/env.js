import 'dotenv/config';
import { z } from 'zod';
export const env = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(4002),
  NODE_ENV: z.string().default('development'),
  TRUST_PROXY: z.string().optional(),
  CLIENT_URL: z.string().min(1).default('http://localhost:3000'),
  MONGODB_URI: z.string().min(1), MONGODB_DB: z.string().default('amazon_catalog'),
  UPSTASH_REDIS_URL: z.string().url(), JWT_ACCESS_SECRET: z.string().min(32),
  CATALOG_CURRENCY: z.enum(['VND', 'USD']).default('VND'),
  CACHE_TTL_SECONDS: z.coerce.number().int().min(5).max(300).default(60),
  R2_ACCOUNT_ID: z.string().default(''), R2_ACCESS_KEY_ID: z.string().default(''),
  R2_SECRET_ACCESS_KEY: z.string().default(''), R2_BUCKET: z.string().default(''),
  R2_PUBLIC_BASE_URL: z.union([z.string().url(), z.literal('')]).default(''),
}).parse(process.env);
