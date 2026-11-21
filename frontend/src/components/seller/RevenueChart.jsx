import { formatVnd } from '@/lib/format';
import styles from './seller.module.css';

/** Daily revenue bars (pure CSS, no chart library). `daily` = [{ day: 'YYYY-MM-DD', revenue, orders }] */
export default function RevenueChart({ daily }) {
  const max = Math.max(...daily.map((d) => d.revenue), 1);
  // Label every day on short ranges, otherwise about 7 labels
  const step = Math.max(1, Math.ceil(daily.length / 7));

  return (
    <div className={styles.chart} role="img" aria-label="Revenue per day">
      {daily.map((d, index) => (
        <div key={d.day} className={styles.barCol} title={`${d.day}: ${formatVnd(d.revenue)} · ${d.orders} package${d.orders === 1 ? '' : 's'}`}>
          <div className={styles.bar} style={{ height: `${Math.max((d.revenue / max) * 100, d.revenue > 0 ? 4 : 1)}%` }} />
          <span className={styles.barLabel}>{index % step === 0 ? d.day.slice(5) : ' '}</span>
        </div>
      ))}
    </div>
  );
}
