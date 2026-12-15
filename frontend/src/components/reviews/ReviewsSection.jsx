'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { reviewApi } from '@/lib/servicesApi';
import { getErrorMessage, timeAgo } from '@/lib/format';
import Stars from './Stars';
import orderStyles from '@/components/orders/orders.module.css';
import styles from './reviews.module.css';

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const EMPTY_FORM = { rating: 0, title: '', content: '', media_urls: [] };

/** Rating summary + reviews list + "write a review" (Verified Purchase buyers only). */
export default function ReviewsSection({ spuId }) {
  const { user } = useAuth();

  const [stats, setStats] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, has_more: false, total: 0 });
  const [filters, setFilters] = useState({ sort: 'helpful', rating: null, verifiedOnly: false });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [eligibility, setEligibility] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [uploadConfig, setUploadConfig] = useState({ mode: 'url', max_photos: 5 });
  const [linkInput, setLinkInput] = useState('');
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState('');
  const [replyDrafts, setReplyDrafts] = useState({});

  const fetchReviews = useCallback(
    async (page = 1) => {
      try {
        const { data } = await reviewApi.get(`/api/reviews/products/${spuId}`, {
          params: {
            sort: filters.sort,
            page,
            ...(filters.rating ? { rating: filters.rating } : {}),
            ...(filters.verifiedOnly ? { verifiedOnly: 'true' } : {}),
          },
        });
        setStats(data.stats);
        setReviews((prev) => (page === 1 ? data.reviews : [...prev, ...data.reviews]));
        setPagination(data.pagination);
        setError('');
      } catch (err) {
        setError(getErrorMessage(err, 'Unable to load reviews.'));
      } finally {
        setLoading(false);
      }
    },
    [spuId, filters]
  );

  useEffect(() => {
    setLoading(true);
    fetchReviews(1);
  }, [fetchReviews]);

  const loadEligibility = useCallback(async () => {
    try {
      const { data } = await reviewApi.get(`/api/reviews/products/${spuId}/eligibility`);
      setEligibility(data);
    } catch {
      setEligibility(null);
    }
  }, [spuId]);

  useEffect(() => {
    if (user) loadEligibility();
  }, [user, loadEligibility]);

  const openForm = async () => {
    setNotice('');
    setFieldErrors({});
    const mine = eligibility?.my_review;
    setForm(mine ? { rating: mine.rating, title: mine.title || '', content: mine.content, media_urls: mine.media_urls || [] } : EMPTY_FORM);
    setFormOpen(true);
    try {
      const { data } = await reviewApi.get('/api/reviews/upload-config');
      setUploadConfig(data);
    } catch {
      /* image links stay available */
    }
  };

  const addPhotoLink = () => {
    const link = linkInput.trim();
    if (!link) return;
    setForm((f) => ({ ...f, media_urls: [...new Set([...f.media_urls, link])] }));
    setLinkInput('');
  };

  const uploadPhoto = async (file) => {
    if (!file) return;
    if (file.size > MAX_PHOTO_BYTES) return setFieldErrors({ media_urls: 'Each photo can be at most 5 MB.' });

    setUploading(true);
    setFieldErrors({});
    try {
      // 1) ask review-service for a presigned URL (valid 60s)  2) PUT the file straight to R2
      const { data } = await reviewApi.post('/api/reviews/upload-url', { content_type: file.type });
      const put = await fetch(data.upload_url, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file });
      if (!put.ok) throw new Error(`Upload failed (${put.status})`);
      setForm((f) => ({ ...f, media_urls: [...f.media_urls, data.public_url] }));
    } catch (err) {
      setFieldErrors({ media_urls: getErrorMessage(err, 'Photo upload failed.') });
    } finally {
      setUploading(false);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFieldErrors({});
    setError('');
    try {
      const { data } = await reviewApi.post(`/api/reviews/products/${spuId}`, form);
      setFormOpen(false);
      setNotice(data.created ? 'Thanks! Your review is live.' : 'Your review was updated.');
      await Promise.all([fetchReviews(1), loadEligibility()]);
    } catch (err) {
      if (err.response?.data?.errors) setFieldErrors(err.response.data.errors);
      else setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const removeMine = async (review) => {
    if (!window.confirm('Delete your review?')) return;
    try {
      await reviewApi.delete(`/api/reviews/${review.id}`);
      setNotice('Your review was deleted.');
      await Promise.all([fetchReviews(1), loadEligibility()]);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const vote = async (review) => {
    try {
      const { data } = await reviewApi.post(`/api/reviews/${review.id}/helpful`);
      setReviews((prev) =>
        prev.map((r) => (r.id === review.id ? { ...r, helpful_count: data.helpful_count, has_voted_helpful: data.voted } : r))
      );
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const sendReply = async (review) => {
    const content = (replyDrafts[review.id] || '').trim();
    if (content.length < 2) return;
    try {
      const { data } = await reviewApi.post(`/api/reviews/${review.id}/reply`, { content });
      setReviews((prev) => prev.map((r) => (r.id === review.id ? { ...r, seller_reply: data.seller_reply } : r)));
      setReplyDrafts((d) => ({ ...d, [review.id]: '' }));
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const toggleRating = (star) => setFilters((f) => ({ ...f, rating: f.rating === star ? null : star }));

  return (
    <section id="reviews" className={orderStyles.card} aria-labelledby="reviews-heading">
      <div className={orderStyles.cardHeader}>
        <div>
          <h2 id="reviews-heading">Customer reviews</h2>
          <p className={orderStyles.hint}>Only customers who received the product can review it (Verified Purchase).</p>
        </div>
        {user && eligibility?.eligible && !formOpen && (
          <button type="button" className={`${orderStyles.btn} ${orderStyles.btnPrimary}`} onClick={openForm}>
            {eligibility.my_review ? 'Edit your review' : 'Write a review'}
          </button>
        )}
      </div>

      {notice && <div className={`${orderStyles.notice} ${orderStyles.noticeSuccess}`} role="status">{notice}</div>}
      {error && <div className={`${orderStyles.notice} ${orderStyles.noticeError}`} role="alert">{error}</div>}

      {!user && (
        <p className={orderStyles.hint}>
          <Link href={`/signin`}>Sign in</Link> to write a review or vote.
        </p>
      )}
      {user && eligibility && !eligibility.eligible && (
        <p className={orderStyles.hint}>You can review this product after your order has been delivered.</p>
      )}

      {formOpen && (
        <form className={styles.form} onSubmit={submit} noValidate>
          <div>
            <label>Your rating</label>
            <div className={styles.starPicker} role="radiogroup" aria-label="Rating">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={form.rating === n}
                  aria-label={`${n} star${n > 1 ? 's' : ''}`}
                  className={form.rating >= n ? 'on' : ''}
                  onClick={() => setForm((f) => ({ ...f, rating: n }))}
                >
                  ★
                </button>
              ))}
            </div>
            {fieldErrors.rating && <div className={styles.fieldError}>{fieldErrors.rating}</div>}
          </div>

          <div>
            <label htmlFor="review-title">Headline (optional)</label>
            <input id="review-title" type="text" value={form.title} maxLength={150} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} />
            {fieldErrors.title && <div className={styles.fieldError}>{fieldErrors.title}</div>}
          </div>

          <div>
            <label htmlFor="review-content">Your review</label>
            <textarea id="review-content" value={form.content} maxLength={3000} onChange={(e) => setForm((f) => ({ ...f, content: e.target.value }))} />
            {fieldErrors.content && <div className={styles.fieldError}>{fieldErrors.content}</div>}
          </div>

          <div>
            <label>Photos (optional, up to {uploadConfig.max_photos})</label>
            {uploadConfig.mode === 'r2' ? (
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={uploading || form.media_urls.length >= uploadConfig.max_photos}
                onChange={(e) => {
                  uploadPhoto(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            ) : (
              <div className={styles.replyForm}>
                <input
                  type="text"
                  placeholder="Paste an https:// image link"
                  value={linkInput}
                  onChange={(e) => setLinkInput(e.target.value)}
                />
                <button type="button" className={orderStyles.btn} onClick={addPhotoLink} disabled={form.media_urls.length >= uploadConfig.max_photos}>
                  Add
                </button>
              </div>
            )}
            {uploading && <div className={orderStyles.hint}>Uploading…</div>}
            {fieldErrors.media_urls && <div className={styles.fieldError}>{fieldErrors.media_urls}</div>}
            <div className={styles.thumbRow}>
              {form.media_urls.map((url) => (
                <div key={url} className={styles.thumb}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className={styles.photo} src={url} alt="Review attachment" />
                  <button type="button" aria-label="Remove photo" onClick={() => setForm((f) => ({ ...f, media_urls: f.media_urls.filter((u) => u !== url) }))}>×</button>
                </div>
              ))}
            </div>
          </div>

          <div className={orderStyles.btnRow} style={{ marginTop: 0 }}>
            <button type="submit" className={`${orderStyles.btn} ${orderStyles.btnPrimary}`} disabled={saving || uploading}>
              {saving ? 'Saving…' : 'Submit review'}
            </button>
            <button type="button" className={orderStyles.btn} onClick={() => setFormOpen(false)} disabled={saving}>Cancel</button>
          </div>
        </form>
      )}

      {stats && stats.total_reviews > 0 && (
        <div className={styles.summary}>
          <div>
            <div className={styles.avg}>{stats.weighted_average.toFixed(1)}</div>
            <Stars value={stats.weighted_average} size={20} />
            <p className={orderStyles.hint}>
              {stats.total_reviews} review{stats.total_reviews > 1 ? 's' : ''} · plain average {stats.raw_average.toFixed(2)}
              {stats.unique_readers ? ` · ${stats.unique_readers} readers` : ''}
            </p>
          </div>
          <div>
            {[5, 4, 3, 2, 1].map((star) => (
              <button
                key={star}
                type="button"
                className={`${styles.ratingRow} ${filters.rating === star ? styles.ratingRowActive : ''}`}
                onClick={() => toggleRating(star)}
                aria-pressed={filters.rating === star}
              >
                <span>{star} ★</span>
                <span className={styles.track}><span className={styles.fill} style={{ display: 'block', width: `${stats.percentages[star]}%` }} /></span>
                <span>{stats.percentages[star]}%</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {stats && stats.total_reviews > 0 && (
        <div className={styles.toolbar}>
          <label>
            Sort by{' '}
            <select value={filters.sort} onChange={(e) => setFilters((f) => ({ ...f, sort: e.target.value }))}>
              <option value="helpful">Most helpful</option>
              <option value="newest">Newest</option>
            </select>
          </label>
          <label>
            <input type="checkbox" checked={filters.verifiedOnly} onChange={(e) => setFilters((f) => ({ ...f, verifiedOnly: e.target.checked }))} /> Verified purchases only
          </label>
          {filters.rating && (
            <button type="button" className={orderStyles.btn} onClick={() => setFilters((f) => ({ ...f, rating: null }))}>
              {filters.rating}★ only ✕
            </button>
          )}
        </div>
      )}

      {loading ? (
        <p className={orderStyles.empty} role="status">Loading reviews…</p>
      ) : reviews.length === 0 ? (
        <p className={orderStyles.empty}>{stats?.total_reviews ? 'No reviews match these filters.' : 'No reviews yet.'}</p>
      ) : (
        reviews.map((review) => (
          <article key={review.id} className={styles.review}>
            <div className={styles.reviewHead}>
              <strong>{review.user_name}</strong>
              {review.verified_purchase && <span className={`${orderStyles.badge} ${orderStyles.amber}`}>Verified Purchase</span>}
              <Stars value={review.rating} />
              <span className={orderStyles.hint}>{timeAgo(review.created_at)}{review.variant_label ? ` · ${review.variant_label}` : ''}</span>
            </div>
            {review.title && <div className={styles.reviewTitle}>{review.title}</div>}
            <div className={styles.reviewBody}>{review.content}</div>
            {review.media_urls.length > 0 && (
              <div className={styles.photos}>
                {review.media_urls.map((url) => (
                  <a key={url} href={url} target="_blank" rel="noopener noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img className={styles.photo} src={url} alt="Customer photo" loading="lazy" />
                  </a>
                ))}
              </div>
            )}

            <div className={styles.reviewActions}>
              <button
                type="button"
                className={orderStyles.btn}
                onClick={() => vote(review)}
                disabled={!user || review.is_mine}
                aria-pressed={review.has_voted_helpful}
                title={!user ? 'Sign in to vote' : review.is_mine ? 'You cannot vote on your own review' : ''}
              >
                {review.has_voted_helpful ? '✓ Helpful' : 'Helpful'} ({review.helpful_count})
              </button>
              {review.is_mine && (
                <button type="button" className={`${orderStyles.btn} ${orderStyles.btnDanger}`} onClick={() => removeMine(review)}>Delete</button>
              )}
            </div>

            {review.seller_reply && (
              <div className={styles.reply}>
                <strong>Response from {review.seller_reply.seller_name}</strong>
                <div>{review.seller_reply.content}</div>
              </div>
            )}
            {review.can_reply && (
              <div className={styles.replyForm}>
                <input
                  type="text"
                  placeholder={review.seller_reply ? 'Update your reply…' : 'Reply as the seller…'}
                  value={replyDrafts[review.id] || ''}
                  maxLength={1000}
                  onChange={(e) => setReplyDrafts((d) => ({ ...d, [review.id]: e.target.value }))}
                />
                <button type="button" className={orderStyles.btn} onClick={() => sendReply(review)}>Reply</button>
              </div>
            )}
          </article>
        ))
      )}

      {pagination.has_more && (
        <button type="button" className={orderStyles.btn} onClick={() => fetchReviews(pagination.page + 1)}>
          Show more reviews
        </button>
      )}
    </section>
  );
}
