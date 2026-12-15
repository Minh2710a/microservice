'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { reviewApi } from '@/lib/servicesApi';
import { getErrorMessage, timeAgo } from '@/lib/format';
import orderStyles from '@/components/orders/orders.module.css';
import styles from './reviews.module.css';

const ROLE_BADGE = {
  seller: ['Seller', 'blue'],
  verified_buyer: ['Verified buyer', 'amber'],
  admin: ['Admin', 'green'],
};

/** Customer questions & answers of a product. Supports question upvotes & role-badged answers. */
export default function QuestionsSection({ spuId }) {
  const { user } = useAuth();

  const [questions, setQuestions] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, has_more: false });
  const [sort, setSort] = useState('popular');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [drafts, setDrafts] = useState({});
  const [busyId, setBusyId] = useState('');

  const load = useCallback(
    async (page = 1) => {
      try {
        const { data } = await reviewApi.get(`/api/reviews/products/${spuId}/questions`, { params: { page, sort } });
        setQuestions((prev) => (page === 1 ? data.questions : [...prev, ...data.questions]));
        setPagination(data.pagination);
        setError('');
      } catch (err) {
        setError(getErrorMessage(err, 'Unable to load questions.'));
      } finally {
        setLoading(false);
      }
    },
    [spuId, sort]
  );

  useEffect(() => {
    setLoading(true);
    load(1);
  }, [load]);

  const ask = async (e) => {
    e.preventDefault();
    setAsking(true);
    setError('');
    try {
      await reviewApi.post(`/api/reviews/products/${spuId}/questions`, { question });
      setQuestion('');
      await load(1);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setAsking(false);
    }
  };

  const upvote = async (q) => {
    setError('');
    try {
      const { data } = await reviewApi.post(`/api/reviews/questions/${q.id}/upvote`);
      setQuestions((prev) =>
        prev.map((item) => (item.id === q.id ? { ...item, upvote_count: data.upvote_count, has_upvoted: data.upvoted } : item))
      );
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const answer = async (q) => {
    const content = (drafts[q.id] || '').trim();
    if (content.length < 2) return;
    setBusyId(q.id);
    setError('');
    try {
      const { data } = await reviewApi.post(`/api/reviews/questions/${q.id}/answers`, { content });
      setQuestions((prev) => prev.map((item) => (item.id === q.id ? data.question : item)));
      setDrafts((d) => ({ ...d, [q.id]: '' }));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyId('');
    }
  };

  return (
    <section id="questions" className={orderStyles.card} aria-labelledby="qa-heading">
      <div className={orderStyles.cardHeader}>
        <div>
          <h2 id="qa-heading">Customer questions &amp; answers</h2>
          <p className={orderStyles.hint}>Ask about this product. Upvote useful questions; sellers and verified buyers can answer.</p>
        </div>
        <label className={orderStyles.hint}>
          Sort by{' '}
          <select value={sort} onChange={(e) => setSort(e.target.value)} style={{ border: '1px solid #c6cccd', borderRadius: 6, padding: '5px 8px', fontSize: 12 }}>
            <option value="popular">Most upvoted</option>
            <option value="newest">Newest</option>
          </select>
        </label>
      </div>

      {error && <div className={`${orderStyles.notice} ${orderStyles.noticeError}`} role="alert">{error}</div>}

      {user ? (
        <form className={styles.askForm} onSubmit={ask}>
          <input
            type="text"
            placeholder="Ask a question (5-500 characters)"
            value={question}
            maxLength={500}
            onChange={(e) => setQuestion(e.target.value)}
            aria-label="Your question"
          />
          <button type="submit" className={`${orderStyles.btn} ${orderStyles.btnPrimary}`} disabled={asking || question.trim().length < 5}>
            {asking ? 'Posting…' : 'Ask'}
          </button>
        </form>
      ) : (
        <p className={orderStyles.hint}><Link href="/signin">Sign in</Link> to ask, upvote or answer a question.</p>
      )}

      {loading ? (
        <p className={orderStyles.empty} role="status">Loading questions…</p>
      ) : questions.length === 0 ? (
        <p className={orderStyles.empty}>No questions yet. Be the first to ask.</p>
      ) : (
        questions.map((q) => (
          <div key={q.id} className={styles.question}>
            <div className={styles.reviewHead} style={{ justifyContent: 'space-between' }}>
              <div>
                <div className={styles.qText}>Q: {q.question}</div>
                <div className={orderStyles.hint}>{q.user_name} · {timeAgo(q.created_at)}</div>
              </div>
              <button
                type="button"
                className={orderStyles.btn}
                onClick={() => upvote(q)}
                disabled={!user || q.is_mine}
                aria-pressed={q.has_upvoted}
                title={!user ? 'Sign in to upvote' : q.is_mine ? 'You cannot upvote your own question' : ''}
              >
                {q.has_upvoted ? '✓ Upvoted' : '▲ Upvote'} ({q.upvote_count || 0})
              </button>
            </div>

            {q.answers.map((a) => {
              const badge = ROLE_BADGE[a.role];
              return (
                <div key={a.id} className={styles.answer}>
                  <div>
                    <strong>{a.user_name}</strong>{' '}
                    {badge && <span className={`${orderStyles.badge} ${orderStyles[badge[1]]}`}>{badge[0]}</span>}
                    <span className={orderStyles.hint}> · {timeAgo(a.created_at)}</span>
                  </div>
                  <div>{a.content}</div>
                </div>
              );
            })}

            {user && (
              <div className={styles.replyForm}>
                <input
                  type="text"
                  placeholder="Write an answer…"
                  value={drafts[q.id] || ''}
                  maxLength={1000}
                  onChange={(e) => setDrafts((d) => ({ ...d, [q.id]: e.target.value }))}
                  aria-label="Your answer"
                />
                <button type="button" className={orderStyles.btn} disabled={busyId === q.id} onClick={() => answer(q)}>
                  {busyId === q.id ? 'Posting…' : 'Answer'}
                </button>
              </div>
            )}
          </div>
        ))
      )}

      {pagination.has_more && (
        <button type="button" className={orderStyles.btn} onClick={() => load(pagination.page + 1)}>
          Show more questions
        </button>
      )}
    </section>
  );
}
