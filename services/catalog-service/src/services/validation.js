import { z } from 'zod';
import { HttpError } from '../middleware/http.js';
export const id = z.string().uuid();
const key = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/);
const label = z.string().trim().min(1).max(200);
const scalar = z.union([z.string().trim().min(1).max(200), z.number().finite(), z.boolean()]);
export const categoryInput = z.object({
  name: label, parentId: id.nullable().default(null),
  attributeDefinitions: z.array(z.object({ key, type: z.enum(['string','number','boolean']), unit: z.string().max(20).default(''), required: z.boolean().default(false) }).strict()).max(50).default([]),
}).strict();
export const productInput = z.object({
  name: label, brand: label, description: z.string().max(10000).default(''), categoryId: id,
  specs: z.array(z.object({ key, value: scalar }).strict()).max(50).default([]),
  variationAxes: z.array(z.object({ key, values: z.array(label).min(1).max(50) }).strict()).max(5).default([]),
  status: z.enum(['active','draft']).default('active'),
}).strict();
export const skuInput = z.object({
  barcode: z.string().trim().min(1).max(100),
  inventorySkuId: z.string().trim().min(1).max(100).optional(),
  attributes: z.array(z.object({ key, value: label }).strict()).max(5).default([]),
}).strict();
export const sellerInput = z.object({ userId: z.string().min(1).max(100), name: label, reputation: z.number().min(0).max(5), active: z.boolean().default(true) }).strict();
export const offerInput = z.object({
  priceMinor: z.number().int().min(0).max(1000000000), shippingMinor: z.number().int().min(0).max(1000000000),
  stock: z.number().int().min(0).max(10000000), active: z.boolean().default(true),
}).strict();
export function uniqueKeys(items) {
  if (new Set(items.map(x => x.key)).size !== items.length) throw new HttpError(400, 'Duplicate attribute key');
}
export function validateSpecs(definitions, specs) {
  uniqueKeys(specs);
  for (const def of definitions) {
    const attr = specs.find(s => s.key === def.key);
    if (!attr && def.required) throw new HttpError(400, `Required spec: ${def.key}`);
    if (attr && typeof attr.value !== def.type) throw new HttpError(400, `Invalid type for ${def.key}`);
  }
  if (specs.some(s => !definitions.some(d => d.key === s.key))) throw new HttpError(400, 'Unknown category specification');
  return specs.map(s => ({ ...s, unit: definitions.find(d => d.key === s.key).unit }));
}
export function variantKey(axes, attributes) {
  uniqueKeys(attributes);
  if (axes.length !== attributes.length || axes.some(axis => !attributes.some(a => a.key === axis.key && axis.values.includes(a.value)))) {
    throw new HttpError(400, 'SKU must contain exactly one allowed value per variation axis');
  }
  return JSON.stringify([...attributes].sort((a,b) => a.key.localeCompare(b.key)));
}
export function specFilter(raw) {
  if (!raw) return {};
  let parsed;
  try { parsed = JSON.parse(raw); } catch { throw new HttpError(400, 'specs must be JSON'); }
  const range = z.object({ min: z.number().finite().optional(), max: z.number().finite().optional() }).strict()
    .refine(v => v.min !== undefined || v.max !== undefined)
    .refine(v => v.min === undefined || v.max === undefined || v.min <= v.max);
  const filters = z.record(key, z.union([scalar, range])).parse(parsed);
  if (Object.keys(filters).length > 20) throw new HttpError(400, 'Too many spec filters');
  const matches = Object.entries(filters).map(([k,v]) => ({ $elemMatch: { key: k, value: typeof v === 'object' ? {
    ...(v.min !== undefined ? { $gte: v.min } : {}), ...(v.max !== undefined ? { $lte: v.max } : {}),
  } : v } }));
  return matches.length ? { specs: { $all: matches } } : {};
}
