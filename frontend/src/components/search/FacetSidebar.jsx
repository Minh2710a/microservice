'use client';

import styles from '@/components/shop.module.css';

// facets = { brand: [{ value, count }], ram: [...], price: [{ value, label, count }] }
// selected = { brand: [], ram: [], price: [] }
export default function FacetSidebar({ facets, selected, onChange }) {
  const toggle = (field, value) => {
    const list = selected[field];
    if (list.includes(value)) {
      onChange({ ...selected, [field]: list.filter((v) => v !== value) });
    } else {
      onChange({ ...selected, [field]: [...list, value] });
    }
  };

  const renderGroup = (title, field) => (
    <div className={styles.group}>
      <b>{title}</b>
      {facets[field].map((f) => (
        <label key={f.value}>
          <input
            type="checkbox"
            checked={selected[field].includes(f.value)}
            onChange={() => toggle(field, f.value)}
          />{' '}
          {f.label || f.value} <span className={styles.muted}>({f.count})</span>
        </label>
      ))}
    </div>
  );

  return (
    <aside className={`panel ${styles.sidebar}`}>
      {renderGroup('Brand', 'brand')}
      {renderGroup('RAM', 'ram')}
      {renderGroup('Price', 'price')}
    </aside>
  );
}
