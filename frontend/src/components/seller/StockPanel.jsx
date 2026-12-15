'use client';

import { useCallback, useEffect, useState } from 'react';
import { inventoryApi } from '@/lib/servicesApi';
import { getErrorMessage } from '@/lib/format';
import orderStyles from '@/components/orders/orders.module.css';
import styles from './seller.module.css';

/** Resize & compress a picked image file on the client via Canvas -> compact base64 Data URL. */
function compressImageFile(file, maxDim = 640, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Selected file is not a valid image.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

/** Stock of the seller's SKUs with low-stock alerts, restock, and product photo manager. */
export default function StockPanel({ onItems, refreshSignal = 0 }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [lowOnly, setLowOnly] = useState(false);
  const [drafts, setDrafts] = useState({});
  const [photoEditSku, setPhotoEditSku] = useState('');
  const [photoUrlDraft, setPhotoUrlDraft] = useState('');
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

  const openPhotoEditor = (item) => {
    if (photoEditSku === item.sku_id) {
      setPhotoEditSku('');
      setPhotoUrlDraft('');
      return;
    }
    setPhotoEditSku(item.sku_id);
    setPhotoUrlDraft(item.thumbnail_url || '');
    setError('');
    setNotice('');
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please choose an image file (JPG, PNG, WebP).');
      return;
    }
    try {
      setError('');
      const compressed = await compressImageFile(file);
      setPhotoUrlDraft(compressed);
    } catch (err) {
      setError(err.message);
    }
  };

  const savePhoto = async (item, urlToSave) => {
    setBusy(`photo:${item.sku_id}`);
    setError('');
    setNotice('');
    try {
      await inventoryApi.patch(`/api/inventory/seller/skus/${item.sku_id}/image`, {
        thumbnail_url: urlToSave,
      });
      setNotice(urlToSave ? `Updated photo for ${item.product_title}.` : `Removed photo for ${item.product_title}.`);
      setPhotoEditSku('');
      setPhotoUrlDraft('');
      await load();
    } catch (err) {
      setError(getErrorMessage(err, 'Could not update product photo.'));
    } finally {
      setBusy('');
    }
  };

  const deleteProduct = async (item) => {
    if (!window.confirm(`Delete "${item.product_title}" (${item.sku_id})? This cannot be undone.`)) {
      return;
    }
    setBusy(`delete:${item.sku_id}`);
    setError('');
    setNotice('');
    try {
      await inventoryApi.delete(`/api/inventory/seller/skus/${item.sku_id}`);
      setNotice(`Deleted ${item.product_title} (${item.sku_id}).`);
      if (photoEditSku === item.sku_id) {
        setPhotoEditSku('');
        setPhotoUrlDraft('');
      }
      await load();
    } catch (err) {
      setError(getErrorMessage(err, 'Could not delete product.'));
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
          <h2 id="stock-heading">Inventory &amp; Product Photos</h2>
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
        shown.map((item) => {
          const editing = photoEditSku === item.sku_id;
          return (
            <div key={item.sku_id} className={styles.stockRow} style={{ flexDirection: 'column', alignItems: 'stretch' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      width: 52,
                      height: 52,
                      borderRadius: 14,
                      overflow: 'hidden',
                      flexShrink: 0,
                      border: '1px solid rgba(255,255,255,0.85)',
                      background: 'rgba(255,255,255,0.6)',
                      display: 'grid',
                      placeItems: 'center',
                      fontSize: 20,
                    }}
                  >
                    {item.thumbnail_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={item.thumbnail_url} alt={item.product_title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      '📦'
                    )}
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className={orderStyles.title}>
                      {item.product_title}
                      {item.low_stock && <span className={`${orderStyles.badge} ${orderStyles.red}`}>Low stock</span>}
                    </div>
                    <div className={orderStyles.meta}>
                      {item.variant_label} · {item.available_stock} available · {item.reserved_stock} reserved · alert at ≤ {item.low_stock_threshold}
                    </div>
                  </div>
                </div>

                <div className={styles.actions} style={{ marginTop: 0 }}>
                  <button
                    type="button"
                    className={orderStyles.btn}
                    style={{ padding: '7px 13px', fontSize: 12 }}
                    onClick={() => openPhotoEditor(item)}
                  >
                    {editing ? 'Close' : '📷 Photo'}
                  </button>
                  <input
                    type="number"
                    min={1}
                    className={styles.inlineNum}
                    style={{ width: 70 }}
                    value={drafts[item.sku_id] ?? 10}
                    onChange={(e) => setDrafts((d) => ({ ...d, [item.sku_id]: e.target.value }))}
                    aria-label={`Units to add to ${item.product_title}`}
                  />
                  <button
                    type="button"
                    className={`${orderStyles.btn} ${orderStyles.btnPrimary}`}
                    style={{ padding: '7px 14px', fontSize: 12 }}
                    disabled={busy === item.sku_id}
                    onClick={() => restock(item)}
                  >
                    {busy === item.sku_id ? 'Adding…' : '+ Restock'}
                  </button>
                  <button
                    type="button"
                    className={`${orderStyles.btn} ${orderStyles.btnDanger}`}
                    style={{ padding: '7px 13px', fontSize: 12 }}
                    disabled={busy === `delete:${item.sku_id}` || item.reserved_stock > 0}
                    title={item.reserved_stock > 0 ? 'Cannot delete while reserved in active checkouts' : 'Delete product'}
                    onClick={() => deleteProduct(item)}
                  >
                    {busy === `delete:${item.sku_id}` ? 'Deleting…' : '🗑 Delete'}
                  </button>
                </div>
              </div>

              {editing && (
                <div
                  style={{
                    marginTop: 12,
                    padding: 14,
                    borderRadius: 18,
                    background: 'rgba(255, 255, 255, 0.6)',
                    border: '1px solid rgba(255, 255, 255, 0.88)',
                    display: 'grid',
                    gap: 10,
                  }}
                >
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                    {photoUrlDraft && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={photoUrlDraft}
                        alt="Preview"
                        style={{ width: 64, height: 64, borderRadius: 14, objectFit: 'cover', border: '1px solid rgba(255,255,255,0.9)' }}
                      />
                    )}
                    <input
                      type="text"
                      placeholder="Paste image URL (https://...) or upload a file below"
                      value={photoUrlDraft.startsWith('data:image/') ? '(Uploaded image ready to save)' : photoUrlDraft}
                      onChange={(e) => setPhotoUrlDraft(e.target.value)}
                      style={{
                        flex: 1,
                        minWidth: 200,
                        border: '1px solid rgba(148,163,184,0.42)',
                        borderRadius: 9999,
                        padding: '8px 14px',
                        fontSize: 12,
                        background: 'rgba(255,255,255,0.85)',
                      }}
                    />
                  </div>
                  <div className={styles.actions} style={{ marginTop: 0 }}>
                    <label className={orderStyles.btn} style={{ padding: '7px 14px', fontSize: 12, cursor: 'pointer' }}>
                      Upload from device
                      <input type="file" accept="image/*" onChange={handleFileChange} style={{ display: 'none' }} />
                    </label>
                    <button
                      type="button"
                      className={`${orderStyles.btn} ${orderStyles.btnPrimary}`}
                      style={{ padding: '7px 16px', fontSize: 12 }}
                      disabled={busy === `photo:${item.sku_id}` || !photoUrlDraft.trim()}
                      onClick={() => savePhoto(item, photoUrlDraft)}
                    >
                      {busy === `photo:${item.sku_id}` ? 'Saving…' : 'Save photo'}
                    </button>
                    {item.thumbnail_url && (
                      <button
                        type="button"
                        className={`${orderStyles.btn} ${orderStyles.btnDanger}`}
                        style={{ padding: '7px 14px', fontSize: 12 }}
                        disabled={busy === `photo:${item.sku_id}`}
                        onClick={() => savePhoto(item, '')}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })
      )}
    </section>
  );
}
