import { ObjectId } from 'mongodb';
import { collections, MongoUnavailableError } from '../config/mongo.js';
import { redis, helpfulKey, viewsKey } from '../config/redis.js';
import { UpstreamUnavailableError } from '../config/grpcClients.js';
import { verifyPurchase } from '../services/verifiedPurchase.service.js';
import { recomputeStats, getStats } from '../services/ratingStats.service.js';
import { displayName } from '../middleware/auth.middleware.js';
import { r2Enabled, createUploadUrl, isAcceptableMediaUrl, ALLOWED_TYPES } from '../config/r2.js';

export const VERIFIED_WEIGHT = 1.5;
const MAX_MEDIA = Math.min(Math.max(Number(process.env.MAX_REVIEW_MEDIA) || 5, 0), 10);
const SPU_REGEX = /^[A-Za-z0-9_.-]{1,64}$/;
const OBJECT_ID_REGEX = /^[0-9a-f]{24}$/i;
const PAGE_SIZE = 10;

const text = (value) => (typeof value === 'string' ? value.trim() : '');

/** Shared error mapping: a dependency being down is a 503, not a bug. */
export const fail = (res, error, label) => {
  if (error instanceof MongoUnavailableError) {
    return res.status(503).json({ success: false, code: 'DB_UNAVAILABLE', message: 'Reviews are temporarily unavailable. Please try again shortly.' });
  }
  if (error instanceof UpstreamUnavailableError) {
    console.error(`[${label}] ${error.message}`);
    return res.status(503).json({ success: false, code: 'UPSTREAM_UNAVAILABLE', message: 'A required service is temporarily unavailable. Please try again shortly.' });
  }
  console.error(`[${label}]:`, error);
  return res.status(500).json({ success: false, message: 'Server error while handling reviews.' });
};

export const isValidSpu = (spuId) => SPU_REGEX.test(spuId || '');

/** Validate the body of a review. Returns { errors, value }. */
export const validateReview = (body = {}) => {
  const errors = {};
  const rating = Number(body.rating);
  const title = text(body.title);
  const content = text(body.content);
  const media = Array.isArray(body.media_urls) ? body.media_urls.map((u) => text(u)).filter(Boolean) : [];

  if (!Number.isInteger(rating) || rating < 1 || rating > 5) errors.rating = 'Choose a rating from 1 to 5 stars.';
  if (title.length > 150) errors.title = 'The headline can be at most 150 characters.';
  if (content.length < 10) errors.content = 'Please write at least 10 characters.';
  else if (content.length > 3000) errors.content = 'The review can be at most 3000 characters.';
  if (media.length > MAX_MEDIA) errors.media_urls = `You can add at most ${MAX_MEDIA} photos.`;
  else if (!media.every(isAcceptableMediaUrl)) errors.media_urls = 'Photos must be https links (uploaded through this site).';

  return { errors, value: { rating, title, content, media_urls: [...new Set(media)] } };
};

const serializeReview = (doc, { viewerId, viewerRole, voted }) => ({
  id: String(doc._id),
  user_name: doc.user_name,
  rating: doc.rating,
  title: doc.title,
  content: doc.content,
  media_urls: doc.media_urls || [],
  verified_purchase: doc.verified_purchase,
  variant_label: doc.variant_label || '',
  helpful_count: doc.helpful_count || 0,
  has_voted_helpful: voted.has(String(doc._id)),
  is_mine: Boolean(viewerId) && doc.user_id === viewerId,
  can_reply: Boolean(viewerId) && (viewerRole === 'admin' || (viewerRole === 'seller' && doc.seller_id === viewerId)),
  seller_reply: doc.seller_reply || null,
  created_at: doc.created_at,
  updated_at: doc.updated_at,
});

/** Which of these reviews did the viewer mark helpful? (one pipelined Redis round trip) */
const votedSet = async (docs, viewerId) => {
  if (!viewerId || docs.length === 0) return new Set();
  try {
    const pipeline = redis.pipeline();
    docs.forEach((d) => pipeline.sismember(helpfulKey(String(d._id)), viewerId));
    const results = await pipeline.exec();
    return new Set(docs.filter((d, i) => results[i]?.[1] === 1).map((d) => String(d._id)));
  } catch (error) {
    console.warn(`[Reviews] Could not read helpful votes: ${error.message}`);
    return new Set();
  }
};

/** Unique readers per product with a HyperLogLog (PFADD/PFCOUNT, ~12KB however many readers). */
const trackReader = async (spuId, identifier) => {
  try {
    const results = await redis.pipeline().pfadd(viewsKey(spuId), identifier).pfcount(viewsKey(spuId)).exec();
    return results[1]?.[1] ?? null;
  } catch {
    return null;
  }
};

/**
 * GET /api/reviews/products/:spuId?rating=5&verifiedOnly=true&sort=helpful|newest&page=1
 */
export const getProductReviews = async (req, res) => {
  const { spuId } = req.params;
  if (!isValidSpu(spuId)) return res.status(404).json({ success: false, message: 'Product not found.' });

  try {
    const { reviews } = collections();
    const filter = { spu_id: spuId };
    const rating = Number(req.query.rating);
    if (Number.isInteger(rating) && rating >= 1 && rating <= 5) filter.rating = rating;
    if (req.query.verifiedOnly === 'true') filter.verified_purchase = true;

    const sort = req.query.sort === 'newest' ? { created_at: -1 } : { helpful_count: -1, created_at: -1 };
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || PAGE_SIZE, 1), 30);
    const viewerId = req.user?.userId || null;

    const [docs, total, stats] = await Promise.all([
      reviews.find(filter).sort(sort).skip((page - 1) * limit).limit(limit).toArray(),
      reviews.countDocuments(filter),
      getStats(spuId),
    ]);
    const [voted, uniqueReaders] = await Promise.all([votedSet(docs, viewerId), trackReader(spuId, viewerId || req.ip)]);

    return res.status(200).json({
      success: true,
      stats: { ...stats, unique_readers: uniqueReaders },
      reviews: docs.map((d) => serializeReview(d, { viewerId, viewerRole: req.user?.role, voted })),
      pagination: { page, limit, total, has_more: page * limit < total },
    });
  } catch (error) {
    return fail(res, error, 'GetProductReviews Controller Error');
  }
};

/** GET /api/reviews/products/:spuId/eligibility   (signed in) */
export const getEligibility = async (req, res) => {
  const { spuId } = req.params;
  if (!isValidSpu(spuId)) return res.status(404).json({ success: false, message: 'Product not found.' });

  try {
    const { reviews } = collections();
    const [purchase, mine] = await Promise.all([
      verifyPurchase({ userId: req.user.userId, spuId }),
      reviews.findOne({ spu_id: spuId, user_id: req.user.userId }),
    ]);

    return res.status(200).json({
      success: true,
      eligible: purchase.is_verified,
      variant_label: purchase.is_verified ? purchase.variant_label : null,
      delivered_at: purchase.is_verified ? purchase.delivered_at : null,
      my_review: mine
        ? { id: String(mine._id), rating: mine.rating, title: mine.title, content: mine.content, media_urls: mine.media_urls || [] }
        : null,
    });
  } catch (error) {
    return fail(res, error, 'GetEligibility Controller Error');
  }
};

/**
 * POST /api/reviews/products/:spuId   { rating, title?, content, media_urls? }
 * Only a buyer whose package was DELIVERED may review (checked with order-service over gRPC).
 * One review per user per product: posting again edits it.
 */
export const saveReview = async (req, res) => {
  const { spuId } = req.params;
  if (!isValidSpu(spuId)) return res.status(404).json({ success: false, message: 'Product not found.' });

  const { errors, value } = validateReview(req.body);
  if (Object.keys(errors).length > 0) {
    return res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Please correct your review.', errors });
  }

  try {
    const purchase = await verifyPurchase({ userId: req.user.userId, spuId });
    if (!purchase.is_verified) {
      return res.status(403).json({
        success: false,
        code: 'NOT_VERIFIED_BUYER',
        message: 'Only customers who received this product can review it.',
      });
    }

    const { reviews } = collections();
    const now = new Date();
    const result = await reviews.findOneAndUpdate(
      { spu_id: spuId, user_id: req.user.userId },
      {
        $set: {
          sku_id: purchase.sku_id,
          variant_label: purchase.variant_label,
          user_name: displayName(req.user),
          seller_id: purchase.seller_id,
          rating: value.rating,
          title: value.title,
          content: value.content,
          media_urls: value.media_urls,
          verified_purchase: true,
          verified_sub_order_id: purchase.sub_order_id,
          weight: VERIFIED_WEIGHT,
          updated_at: now,
        },
        $setOnInsert: { created_at: now, helpful_count: 0, seller_reply: null },
      },
      { upsert: true, returnDocument: 'after', includeResultMetadata: true }
    );

    const created = !result.lastErrorObject?.updatedExisting;
    const stats = await recomputeStats(spuId);
    return res
      .status(created ? 201 : 200)
      .json({ success: true, created, review: serializeReview(result.value, { viewerId: req.user.userId, voted: new Set() }), stats });
  } catch (error) {
    return fail(res, error, 'SaveReview Controller Error');
  }
};

/** DELETE /api/reviews/:reviewId   (the author, or an admin) */
export const deleteReview = async (req, res) => {
  const { reviewId } = req.params;
  if (!OBJECT_ID_REGEX.test(reviewId)) return res.status(404).json({ success: false, message: 'Review not found.' });

  try {
    const { reviews } = collections();
    const review = await reviews.findOne({ _id: new ObjectId(reviewId) });
    if (!review || (review.user_id !== req.user.userId && req.user.role !== 'admin')) {
      return res.status(404).json({ success: false, message: 'Review not found.' });
    }

    await reviews.deleteOne({ _id: review._id });
    redis.del(helpfulKey(reviewId)).catch(() => {});
    const stats = await recomputeStats(review.spu_id);
    return res.status(200).json({ success: true, stats });
  } catch (error) {
    return fail(res, error, 'DeleteReview Controller Error');
  }
};

/** POST /api/reviews/:reviewId/helpful   (toggle; one vote per user, atomic in Redis) */
export const toggleHelpful = async (req, res) => {
  const { reviewId } = req.params;
  if (!OBJECT_ID_REGEX.test(reviewId)) return res.status(404).json({ success: false, message: 'Review not found.' });

  try {
    const { reviews } = collections();
    const review = await reviews.findOne({ _id: new ObjectId(reviewId) }, { projection: { user_id: 1 } });
    if (!review) return res.status(404).json({ success: false, message: 'Review not found.' });
    if (review.user_id === req.user.userId) {
      return res.status(400).json({ success: false, code: 'OWN_REVIEW', message: 'You cannot vote on your own review.' });
    }

    let outcome;
    try {
      outcome = await redis.toggleHelpful(helpfulKey(reviewId), req.user.userId);
    } catch (error) {
      console.error('[Helpful] Redis unavailable:', error.message);
      return res.status(503).json({ success: false, code: 'CACHE_UNAVAILABLE', message: 'Voting is temporarily unavailable.' });
    }

    const voted = Number(outcome[0]) === 1;
    const count = Number(outcome[1]);
    await reviews.updateOne({ _id: review._id }, { $set: { helpful_count: count } });
    return res.status(200).json({ success: true, voted, helpful_count: count });
  } catch (error) {
    return fail(res, error, 'ToggleHelpful Controller Error');
  }
};

/** POST /api/reviews/:reviewId/reply   { content }   (the seller who sold it, or an admin) */
export const replyToReview = async (req, res) => {
  const { reviewId } = req.params;
  if (!OBJECT_ID_REGEX.test(reviewId)) return res.status(404).json({ success: false, message: 'Review not found.' });

  const content = text(req.body?.content);
  if (content.length < 2 || content.length > 1000) {
    return res.status(400).json({ success: false, message: 'A reply needs 2 to 1000 characters.' });
  }

  try {
    const { reviews } = collections();
    const review = await reviews.findOne({ _id: new ObjectId(reviewId) });
    // Another seller's review looks exactly like a missing one
    if (!review || (req.user.role !== 'admin' && review.seller_id !== req.user.userId)) {
      return res.status(404).json({ success: false, message: 'Review not found.' });
    }

    const reply = {
      seller_id: req.user.userId,
      seller_name: displayName(req.user),
      content,
      replied_at: new Date(),
    };
    await reviews.updateOne({ _id: review._id }, { $set: { seller_reply: reply, updated_at: new Date() } });
    // Notify the reviewer (fire-and-forget)
    const notifUrl = (process.env.NOTIFICATION_SERVICE_URL || 'http://localhost:4007').replace(/\/+$/, '');
    fetch(`${notifUrl}/internal/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(process.env.INTERNAL_API_KEY ? { 'x-internal-key': process.env.INTERNAL_API_KEY } : {}) },
      body: JSON.stringify({
        routingKey: 'review.replied',
        payload: {
          reviewId,
          userId: review.user_id,
          spuId: review.spu_id,
          sellerName: reply.seller_name,
          content: reply.content,
          repliedAt: reply.replied_at.toISOString(),
        },
      }),
      signal: AbortSignal.timeout(2000),
    }).catch(() => {});
    return res.status(200).json({ success: true, seller_reply: reply });
  } catch (error) {
    return fail(res, error, 'ReplyToReview Controller Error');
  }
};

/**
 * POST /api/reviews/upload-url   { content_type }
 * R2 configured -> presigned PUT valid 60s (the photo goes browser -> R2, never through Express).
 * Not configured -> { mode: 'url' }: the UI asks for an image link instead.
 */
export const getUploadUrl = async (req, res) => {
  if (!r2Enabled()) {
    return res.status(200).json({ success: true, mode: 'url' });
  }

  const contentType = text(req.body?.content_type).toLowerCase();
  if (!ALLOWED_TYPES[contentType]) {
    return res.status(400).json({ success: false, message: 'Only JPEG, PNG or WebP photos are allowed.' });
  }

  try {
    const upload = await createUploadUrl({ userId: req.user.userId, contentType });
    return res.status(200).json({ success: true, mode: 'r2', content_type: contentType, ...upload });
  } catch (error) {
    console.error('[Upload URL] R2 presign failed:', error.message);
    return res.status(502).json({ success: false, message: 'Photo upload is temporarily unavailable.' });
  }
};

/** GET /api/reviews/upload-config  ->  { mode: 'r2' | 'url' }  (how the UI should collect photos) */
export const getUploadConfig = (req, res) =>
  res.status(200).json({ success: true, mode: r2Enabled() ? 'r2' : 'url', max_photos: MAX_MEDIA });
