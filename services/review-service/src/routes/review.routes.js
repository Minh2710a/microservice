import { Router } from 'express';
import {
  getProductReviews,
  getEligibility,
  saveReview,
  deleteReview,
  toggleHelpful,
  replyToReview,
  getUploadUrl,
  getUploadConfig,
} from '../controllers/review.controller.js';
import { listQuestions, askQuestion, answerQuestion, toggleQuestionUpvote } from '../controllers/qa.controller.js';
import { verifyAccessToken, optionalAuth, requireRole } from '../middleware/auth.middleware.js';
import { rateLimit, userIdKey } from '../middleware/rateLimit.middleware.js';

const router = Router();

const writeLimiter = rateLimit({
  name: 'review-write',
  windowSeconds: 60,
  max: 20,
  keyGenerator: userIdKey,
  message: 'You are posting too fast. Please wait a moment.',
});
const voteLimiter = rateLimit({ name: 'review-vote', windowSeconds: 60, max: 60, keyGenerator: userIdKey });

// Reviews
router.get('/products/:spuId', optionalAuth, getProductReviews);
router.get('/products/:spuId/eligibility', verifyAccessToken, getEligibility);
router.post('/products/:spuId', verifyAccessToken, writeLimiter, saveReview);
router.get('/upload-config', getUploadConfig);
router.post('/upload-url', verifyAccessToken, writeLimiter, getUploadUrl);
router.post('/:reviewId/helpful', verifyAccessToken, voteLimiter, toggleHelpful);
router.post('/:reviewId/reply', verifyAccessToken, requireRole('seller', 'admin'), writeLimiter, replyToReview);
router.delete('/:reviewId', verifyAccessToken, writeLimiter, deleteReview);

// Customer Q&A
router.get('/products/:spuId/questions', optionalAuth, listQuestions);
router.post('/products/:spuId/questions', verifyAccessToken, writeLimiter, askQuestion);
router.post('/questions/:questionId/upvote', verifyAccessToken, voteLimiter, toggleQuestionUpvote);
router.post('/questions/:questionId/answers', verifyAccessToken, writeLimiter, answerQuestion);

export default router;
