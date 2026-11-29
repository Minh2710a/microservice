'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { notificationApi, NOTIFICATION_BASE_URL } from '@/lib/servicesApi';
import { timeAgo } from '@/lib/format';
import styles from './notifications.module.css';

/**
 * Real-time Header Notification Bell powered by Server-Sent Events (SSE).
 * Shows live unread badge, toast on incoming events, and dropdown inbox.
 */
export default function NotificationBell() {
  const router = useRouter();
  const { user, accessToken } = useAuth();

  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const [toast, setToast] = useState(null);
  const wrapRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const { data } = await notificationApi.get('/api/notifications?limit=25');
      setItems(data.notifications || []);
      setUnread(data.unread_count || 0);
    } catch {
      /* notification-service may be stopped; stay silent */
    }
  }, []);

  useEffect(() => {
    if (!user || !accessToken) return undefined;
    load();

    const url = `${NOTIFICATION_BASE_URL}/api/notifications/stream?token=${encodeURIComponent(accessToken)}`;
    const es = new EventSource(url);

    es.addEventListener('notification', (event) => {
      try {
        const notif = JSON.parse(event.data);
        setItems((prev) => [notif, ...prev.filter((i) => i.id !== notif.id)].slice(0, 30));
        setUnread((u) => u + 1);
        setToast(notif);
        setTimeout(() => setToast((cur) => (cur?.id === notif.id ? null : cur)), 5500);
      } catch {
        /* ignore malformed chunk */
      }
    });

    return () => es.close();
  }, [user, accessToken, load]);

  useEffect(() => {
    const onDocClick = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  if (!user) return null;

  const openItem = async (notif) => {
    setOpen(false);
    setToast(null);
    if (!notif.is_read) {
      setItems((prev) => prev.map((i) => (i.id === notif.id ? { ...i, is_read: true } : i)));
      setUnread((u) => Math.max(0, u - 1));
      notificationApi.patch(`/api/notifications/${notif.id}/read`).catch(() => {});
    }
    if (notif.link) router.push(notif.link);
  };

  const markAll = async () => {
    setItems((prev) => prev.map((i) => ({ ...i, is_read: true })));
    setUnread(0);
    notificationApi.post('/api/notifications/read-all').catch(() => {});
  };

  return (
    <div className={styles.wrap} ref={wrapRef}>
      <button
        type="button"
        className={styles.bellBtn}
        onClick={() => setOpen((v) => !v)}
        aria-label={`Notifications${unread ? ` (${unread} unread)` : ''}`}
        aria-expanded={open}
      >
        🔔
        {unread > 0 && <span className={styles.count}>{unread > 99 ? '99+' : unread}</span>}
      </button>

      {open && (
        <div className={styles.dropdown} role="dialog" aria-label="Notifications">
          <div className={styles.head}>
            <span>Notifications</span>
            {unread > 0 && (
              <button type="button" className={styles.markAll} onClick={markAll}>
                Mark all read
              </button>
            )}
          </div>
          {items.length === 0 ? (
            <div className={styles.empty}>You have no notifications yet.</div>
          ) : (
            items.map((n) => (
              <button
                key={n.id}
                type="button"
                className={`${styles.item} ${!n.is_read ? styles.unread : ''}`}
                onClick={() => openItem(n)}
              >
                <div className={styles.itemTitle}>{n.title}</div>
                <div className={styles.itemBody}>{n.body}</div>
                <div className={styles.itemTime}>{timeAgo(n.created_at)}</div>
              </button>
            ))
          )}
        </div>
      )}

      {toast && (
        <div className={styles.toast} role="status" onClick={() => openItem(toast)}>
          <div className={styles.toastTitle}>🔔 {toast.title}</div>
          <div className={styles.toastBody}>{toast.body}</div>
        </div>
      )}
    </div>
  );
}
