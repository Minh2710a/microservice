import { formatVnd } from '@/lib/format';
import styles from './seller.module.css';

/** Daily revenue bars (pure CSS, no chart library). `daily` = [{ day: 'YYYY-MM-DD', revenue, orders }] */
export default function RevenueChart({ daily }) {
  const max = Math.max(...daily.map((d) => d.revenue), 1);

  return (
    <div className={styles.chart} role="img" aria-label="Revenue per day">
      {daily.map((d) => (
        <div key={d.day} className={styles.barCol} title={`${d.day}: ${formatVnd(d.revenue)} · ${d.orders} package${d.orders === 1 ? '' : 's'}`}>
          <div className={styles.barTrack}>
            <div className={styles.bar} style={{ height: `${Math.max((d.revenue / max) * 100, d.revenue > 0 ? 4 : 1)}%` }} />
          </div>
          <span className={styles.barLabel}>{d.day.slice(5)}</span>
        </div>
      ))}
    </div>
  );
}
