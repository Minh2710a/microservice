import { collections } from '../config/mongo.js';
import { orderService } from '../config/grpcClients.js';

/**
 * Upsert one delivered purchase record into the local MongoDB `verified_purchases` replica.
 * Idempotent via the unique index `{ user_id, spu_id, sku_id }`.
 */
export const recordVerifiedPurchase = async ({
  userId,
  spuId,
  skuId,
  variantLabel = '',
  sellerId = '',
  subOrderId = '',
  deliveredAt = new Date(),
}) => {
  if (!userId || !spuId || !skuId) return;
  const { verifiedPurchases } = collections();
  const deliveredDate = deliveredAt instanceof Date ? deliveredAt : new Date(deliveredAt || Date.now());

  await verifiedPurchases.updateOne(
    { user_id: userId, spu_id: spuId, sku_id: skuId },
    {
      $set: {
        variant_label: variantLabel || '',
        seller_id: sellerId || '',
        sub_order_id: subOrderId || '',
        delivered_at: deliveredDate,
      },
    },
    { upsert: true }
  );
};

/**
 * Two-tier Verified Purchase check (per plan56.md §3.6):
 *  1. Check local MongoDB `verified_purchases` collection (<1ms, works even if order-service is down).
 *  2. Fall back to gRPC `OrderService.CheckVerifiedPurchase` against NeonDB; on a positive hit,
 *     backfill `verified_purchases` so subsequent lookups stay local.
 */
export const verifyPurchase = async ({ userId, spuId }) => {
  if (!userId || !spuId) return { is_verified: false };

  const { verifiedPurchases } = collections();
  const local = await verifiedPurchases.findOne(
    { user_id: userId, spu_id: spuId },
    { sort: { delivered_at: -1 } }
  );

  if (local) {
    return {
      is_verified: true,
      sub_order_id: local.sub_order_id || '',
      sku_id: local.sku_id || '',
      variant_label: local.variant_label || '',
      seller_id: local.seller_id || '',
      delivered_at: local.delivered_at ? new Date(local.delivered_at).toISOString() : '',
    };
  }

  const remote = await orderService.checkVerifiedPurchase({ userId, spuId });
  if (remote?.is_verified) {
    // Write-through cache (best effort — never fails the caller)
    recordVerifiedPurchase({
      userId,
      spuId,
      skuId: remote.sku_id,
      variantLabel: remote.variant_label,
      sellerId: remote.seller_id,
      subOrderId: remote.sub_order_id,
      deliveredAt: remote.delivered_at,
    }).catch((err) => console.warn(`[VerifiedPurchase] Local cache backfill skipped: ${err.message}`));
  }

  return remote;
};
