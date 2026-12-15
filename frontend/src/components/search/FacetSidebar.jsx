'use client';

import styles from '@/components/shop.module.css';

// facets = { category: [{ value, count }], brand: [{ value, count }], price: [{ value, label, count }] }
// selected = { category: [], brand: [], price: [] }
export default function FacetSidebar({ facets = {}, selected = {}, onChange }) {
  const toggle = (field, value) => {
    const list = selected[field] || [];
    if (list.includes(value)) {
      onChange({ ...selected, [field]: list.filter((v) => v !== value) });
    } else {
      onChange({ ...selected, [field]: [...list, value] });
    }
  };

  const renderGroup = (title, field) => {
    const options = facets[field] || [];
    return (
      <div className={styles.group}>
        <b>{title}</b>
        {options.length === 0 ? (
          <span className={styles.muted}>No options</span>
        ) : (
          options.map((f) => (
            <label key={f.value}>
              <input
                type="checkbox"
                checked={(selected[field] || []).includes(f.value)}
                onChange={() => toggle(field, f.value)}
              />{' '}
              {f.label || f.value} <span className={styles.muted}>({f.count})</span>
            </label>
          ))
        )}
      </div>
    );
  };

  return (
    <aside className={`panel ${styles.sidebar}`}>
      {renderGroup('Category', 'category')}
      {renderGroup('Brand', 'brand')}
      {renderGroup('Price', 'price')}
    </aside>
  );
}
