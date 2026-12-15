import { ObjectId } from 'mongodb';
import { randomUUID } from 'crypto';
import { collections } from '../config/mongo.js';
import { redis, questionUpvoteKey } from '../config/redis.js';
import { inventoryService, UpstreamUnavailableError } from '../config/grpcClients.js';
import { verifyPurchase } from '../services/verifiedPurchase.service.js';
import { displayName } from '../middleware/auth.middleware.js';
import { fail, isValidSpu } from './review.controller.js';

const OBJECT_ID_REGEX = /^[0-9a-f]{24}$/i;
const MAX_ANSWERS = 50;
const PAGE_SIZE = 10;

const text = (value) => (typeof value === 'string' ? value.trim() : '');

const serializeQuestion = (q, { viewerId = null, upvoted = new Set() } = {}) => ({
  id: String(q._id),
  user_name: q.user_name,
  question: q.question,
  upvote_count: q.upvote_count || 0,
  has_upvoted: upvoted.has(String(q._id)),
  is_mine: Boolean(viewerId) && q.user_id === viewerId,
  created_at: q.created_at,
  answers: (q.answers || []).map((a) => ({
    id: a.answer_id,
    user_name: a.user_name,
    role: a.role,
    content: a.content,
    created_at: a.created_at,
  })),
});

/** Which of these questions did the viewer upvote? (one pipelined Redis round trip) */
const upvotedSet = async (docs, viewerId) => {
  if (!viewerId || docs.length === 0) return new Set();
  try {
    const pipeline = redis.pipeline();
    docs.forEach((d) => pipeline.sismember(questionUpvoteKey(String(d._id)), viewerId));
    const results = await pipeline.exec();
    return new Set(docs.filter((d, i) => results[i]?.[1] === 1).map((d) => String(d._id)));
  } catch (error) {
    console.warn(`[Q&A] Could not read question upvotes: ${error.message}`);
    return new Set();
  }
};

/**
 * Badge of an answer: the shop that sells it ("seller"), a customer who received it
 * ("verified_buyer"), an admin, or an ordinary customer. Lookups failing only lose the badge.
 */
const answererRole = async (user, spuId) => {
  if (user.role === 'admin') return 'admin';
  try {
    const sellers = await inventoryService.getSpuSellers(spuId);
    if (sellers.some((s) => s.seller_id === user.userId)) return 'seller';
  } catch (error) {
    console.warn(`[Q&A] Seller lookup skipped: ${error.message}`);
  }
  try {
    if ((await verifyPurchase({ userId: user.userId, spuId })).is_verified) return 'verified_buyer';
  } catch (error) {
    console.warn(`[Q&A] Buyer lookup skipped: ${error.message}`);
  }
  return 'customer';
};

/** GET /api/reviews/products/:spuId/questions?sort=popular|newest&page=1 */
export const listQuestions = async (req, res) => {
  const { spuId } = req.params;
  if (!isValidSpu(spuId)) return res.status(404).json({ success: false, message: 'Product not found.' });

  try {
    const { questions } = collections();
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const sort = req.query.sort === 'newest' ? { created_at: -1 } : { upvote_count: -1, created_at: -1 };
    const viewerId = req.user?.userId || null;

    const [docs, total] = await Promise.all([
      questions.find({ spu_id: spuId }).sort(sort).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).toArray(),
      questions.countDocuments({ spu_id: spuId }),
    ]);
    const upvoted = await upvotedSet(docs, viewerId);

    return res.status(200).json({
      success: true,
      questions: docs.map((d) => serializeQuestion(d, { viewerId, upvoted })),
      pagination: { page, limit: PAGE_SIZE, total, has_more: page * PAGE_SIZE < total },
    });
  } catch (error) {
    return fail(res, error, 'ListQuestions Controller Error');
  }
};

/** POST /api/reviews/products/:spuId/questions   { question } */
export const askQuestion = async (req, res) => {
  const { spuId } = req.params;
  if (!isValidSpu(spuId)) return res.status(404).json({ success: false, message: 'Product not found.' });

  const question = text(req.body?.question);
  if (question.length < 5 || question.length > 500) {
    return res.status(400).json({ success: false, message: 'A question needs 5 to 500 characters.' });
  }

  try {
    // A question needs a real product (and tells us which shop to notify later)
    const sellers = await inventoryService.getSpuSellers(spuId);
    if (sellers.length === 0) return res.status(404).json({ success: false, message: 'Product not found.' });

    const { questions } = collections();
    const doc = {
      spu_id: spuId,
      seller_ids: sellers.map((s) => s.seller_id),
      user_id: req.user.userId,
      user_name: displayName(req.user),
      question,
      upvote_count: 0,
      answers: [],
      created_at: new Date(),
    };
    const inserted = await questions.insertOne(doc);
    return res
      .status(201)
      .json({ success: true, question: serializeQuestion({ ...doc, _id: inserted.insertedId }, { viewerId: req.user.userId }) });
  } catch (error) {
    return fail(res, error, 'AskQuestion Controller Error');
  }
};

/** POST /api/reviews/questions/:questionId/upvote   (toggle; one upvote per user, atomic in Redis) */
export const toggleQuestionUpvote = async (req, res) => {
  const { questionId } = req.params;
  if (!OBJECT_ID_REGEX.test(questionId)) return res.status(404).json({ success: false, message: 'Question not found.' });

  try {
    const { questions } = collections();
    const question = await questions.findOne({ _id: new ObjectId(questionId) }, { projection: { user_id: 1 } });
    if (!question) return res.status(404).json({ success: false, message: 'Question not found.' });
    if (question.user_id === req.user.userId) {
      return res.status(400).json({ success: false, code: 'OWN_QUESTION', message: 'You cannot upvote your own question.' });
    }

    let outcome;
    try {
      outcome = await redis.toggleHelpful(questionUpvoteKey(questionId), req.user.userId);
    } catch (error) {
      console.error('[Q&A Upvote] Redis unavailable:', error.message);
      return res.status(503).json({ success: false, code: 'CACHE_UNAVAILABLE', message: 'Upvoting is temporarily unavailable.' });
    }

    const upvoted = Number(outcome[0]) === 1;
    const count = Number(outcome[1]);
    await questions.updateOne({ _id: question._id }, { $set: { upvote_count: count } });
    return res.status(200).json({ success: true, upvoted, upvote_count: count });
  } catch (error) {
    return fail(res, error, 'ToggleQuestionUpvote Controller Error');
  }
};

/** POST /api/reviews/questions/:questionId/answers   { content } */
export const answerQuestion = async (req, res) => {
  const { questionId } = req.params;
  if (!OBJECT_ID_REGEX.test(questionId)) return res.status(404).json({ success: false, message: 'Question not found.' });

  const content = text(req.body?.content);
  if (content.length < 2 || content.length > 1000) {
    return res.status(400).json({ success: false, message: 'An answer needs 2 to 1000 characters.' });
  }

  try {
    const { questions } = collections();
    const question = await questions.findOne({ _id: new ObjectId(questionId) }, { projection: { spu_id: 1 } });
    if (!question) return res.status(404).json({ success: false, message: 'Question not found.' });

    const answer = {
      answer_id: randomUUID(),
      user_id: req.user.userId,
      user_name: displayName(req.user),
      role: await answererRole(req.user, question.spu_id),
      content,
      created_at: new Date(),
    };

    // "answers.49 does not exist" keeps a thread from growing without bound, atomically
    const updated = await questions.findOneAndUpdate(
      { _id: question._id, [`answers.${MAX_ANSWERS - 1}`]: { $exists: false } },
      { $push: { answers: answer } },
      { returnDocument: 'after' }
    );
    if (!updated) {
      return res.status(409).json({ success: false, code: 'THREAD_FULL', message: 'This question already has the maximum number of answers.' });
    }
    const upvoted = await upvotedSet([updated], req.user.userId);
    if (updated.user_id && updated.user_id !== req.user.userId) {
      const notifUrl = (process.env.NOTIFICATION_SERVICE_URL || 'http://localhost:4007').replace(/\/+$/, '');
      fetch(`${notifUrl}/internal/events`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(process.env.INTERNAL_API_KEY ? { 'x-internal-key': process.env.INTERNAL_API_KEY } : {}) },
        body: JSON.stringify({
          routingKey: 'qa.answered',
          payload: {
            answerId: answer.answer_id,
            userId: updated.user_id,
            spuId: updated.spu_id,
            answererName: answer.user_name,
            content: answer.content,
          },
        }),
        signal: AbortSignal.timeout(2000),
      }).catch(() => {});
    }
    return res.status(201).json({ success: true, question: serializeQuestion(updated, { viewerId: req.user.userId, upvoted }) });
  } catch (error) {
    if (error instanceof UpstreamUnavailableError) return fail(res, error, 'AnswerQuestion Controller Error');
    return fail(res, error, 'AnswerQuestion Controller Error');
  }
};
