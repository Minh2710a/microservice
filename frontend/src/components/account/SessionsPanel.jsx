'use client';

import { useCallback, useEffect, useState } from 'react';
import api from '@/lib/axios';
import { getErrorMessage, timeAgo } from '@/lib/format';
import styles from './account.module.css';

export default function SessionsPanel() {
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/api/auth/sessions');
      setSessions(data.sessions || []);
      setError('');
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to load your devices.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const signOutDevice = async (session) => {
    setBusyId(session.id);
    setSuccess('');
    try {
      await api.delete(`/api/auth/sessions/${session.id}`);
      setSuccess('Device signed out.');
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const signOutOthers = async () => {
    if (!window.confirm('Sign out of all other devices?')) return;
    setBusyId('others');
    setSuccess('');
    try {
      const { data } = await api.post('/api/auth/sessions/logout-others');
      setSuccess(data.message);
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const otherCount = sessions.filter((s) => !s.current).length;

  return (
    <section className={styles.section} aria-labelledby="devices-heading">
      <div className={styles.sectionHeader}>
        <div>
          <h2 id="devices-heading">Devices &amp; sessions</h2>
          <p className={styles.sectionHint}>
            Browsers and devices that are currently signed in to your account.
            Don&apos;t recognise one? Sign it out.
          </p>
        </div>
        <button
          type="button"
          className={`${styles.btn} ${styles.btnDanger}`}
          onClick={signOutOthers}
          disabled={busyId !== null || otherCount === 0}
        >
          {busyId === 'others' ? 'Signing out…' : 'Sign out of other devices'}
        </button>
      </div>

      {error && <div className={`${styles.notice} ${styles.noticeError}`} role="alert">{error}</div>}
      {success && <div className={`${styles.notice} ${styles.noticeSuccess}`} role="status">{success}</div>}

      {loading ? (
        <p className={styles.empty} role="status">Loading devices…</p>
      ) : sessions.length === 0 ? (
        <p className={styles.empty}>No active sessions found.</p>
      ) : (
        <ul className={styles.list}>
          {sessions.map((session) => (
            <li key={session.id} className={styles.row}>
              <div className={styles.rowMain}>
                <div className={styles.rowTitle}>
                  {session.browser} on {session.os}
                  {session.current && <span className={`${styles.badge} ${styles.badgeGreen}`}>This device</span>}
                </div>
                <div className={styles.rowMeta}>
                  IP {session.ip || 'unknown'} · Last active {timeAgo(session.last_active)} · Signed in{' '}
                  {new Date(session.created_at).toLocaleString()}
                </div>
              </div>
              {!session.current && (
                <div className={styles.rowActions}>
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnDanger}`}
                    onClick={() => signOutDevice(session)}
                    disabled={busyId !== null}
                  >
                    {busyId === session.id ? 'Signing out…' : 'Sign out'}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

