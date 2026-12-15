import styles from './reviews.module.css';

/** Read-only star rating (supports fractions, e.g. 4.6 fills 92%). */
export default function Stars({ value, size = 16 }) {
  const percent = Math.max(0, Math.min(5, Number(value) || 0)) * 20;
  return (
    <span className={styles.stars} style={{ fontSize: size }} role="img" aria-label={`${Number(value || 0).toFixed(1)} out of 5 stars`}>
      <span className={styles.starsBack} aria-hidden="true">★★★★★</span>
      <span className={styles.starsFront} style={{ width: `${percent}%` }} aria-hidden="true">★★★★★</span>
    </span>
  );
}
