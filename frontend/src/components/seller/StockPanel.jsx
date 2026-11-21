'use client';

import { useCallback, useEffect, useState } from 'react';
import { inventoryApi } from '@/lib/servicesApi';
import { getErrorMessage } from '@/lib/format';
import orderStyles from '@/components/orders/orders.module.css';
import styles from './seller.module.css';

/** Stock of the seller's SKUs with low-stock alerts and a restock action. */
export default function StockPanel({ onItems, refreshSignal = 0 }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [lowOnly, setLowOnly] = useState(false);
  const [drafts, setDrafts] = useState({});
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      const { data } = await inventoryApi.get('/api/inventory/seller/items');
      setItems(data.items || []);
      onItems?.(data.items || []);
      setError('');
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to load your stock.'));
    } finally {
      setLoading(false);
    }
  }, [onItems]);

  useEffect(() => {
    load();
  }, [load, refreshSignal]);

  const restock = async (item) => {
    const quantity = Number(drafts[item.sku_id] ?? 10);
    if (!Number.isInteger(quantity) || quantity < 1) return setError('Enter a whole number of units to add.');

    setBusy(item.sku_id);
    setError('');
    setNotice('');
    try {
      await inventoryApi.post(`/api/inventory/seller/skus/${item.sku_id}/restock`, { quantity_add: quantity });
      setNotice(`Added ${quantity} unit${quantity > 1 ? 's' : ''} to ${item.product_title}.`);
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy('');
    }
  };

  const shown = lowOnly ? items.filter((i) => i.low_stock) : items;
  const lowCount = items.filter((i) => i.low_stock).length;

  return (
    <section className={orderStyles.card} aria-labelledby="stock-heading">
      <div className={orderStyles.cardHeader}>
        <div>
          <h2 id="stock-heading">Inventory</h2>
          <p className={orderStyles.hint}>{lowCount ? `${lowCount} item${lowCount > 1 ? 's' : ''} running low` : 'All items are well stocked'}</p>
        </div>
        <label className={orderStyles.hint}>
          <input type="checkbox" checked={lowOnly} onChange={(e) => setLowOnly(e.target.checked)} /> Low stock only
        </label>
      </div>

      {error && <div className={`${orderStyles.notice} ${orderStyles.noticeError}`} role="alert">{error}</div>}
      {notice && <div className={`${orderStyles.notice} ${orderStyles.noticeSuccess}`} role="status">{notice}</div>}

      {loading ? (
        <p className={orderStyles.empty} role="status">Loading stock…</p>
      ) : shown.length === 0 ? (
        <p className={orderStyles.empty}>{items.length ? 'No low-stock items.' : 'You have no products yet.'}</p>
      ) : (
        shown.map((item) => (
          <div key={item.sku_id} className={styles.stockRow}>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className={orderStyles.title}>
                {item.product_title}
                {item.low_stock && <span className={`${orderStyles.badge} ${orderStyles.red}`}>Low stock</span>}
              </div>
              <div className={orderStyles.meta}>
                {item.variant_label} · {item.available_stock} available · {item.reserved_stock} reserved · alert at ≤ {item.low_stock_threshold}
              </div>
            </div>
            <div className={styles.actions} style={{ marginTop: 0 }}>
              <input
                type="number"
                min={1}
                className={styles.inlineNum}
                style={{ width: 72 }}
                value={drafts[item.sku_id] ?? 10}
                onChange={(e) => setDrafts((d) => ({ ...d, [item.sku_id]: e.target.value }))}
                aria-label={`Units to add to ${item.product_title}`}
              />
              <button type="button" className={`${orderStyles.btn} ${orderStyles.btnPrimary}`} disabled={busy === item.sku_id} onClick={() => restock(item)}>
                {busy === item.sku_id ? 'Adding…' : '+ Restock'}
              </button>
            </div>
          </div>
        ))
      )}
    </section>
  );
}
