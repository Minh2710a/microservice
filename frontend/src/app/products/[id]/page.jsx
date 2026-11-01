'use client';
import { Suspense, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import CatalogShell from '@/components/CatalogShell';
import styles from '@/components/catalog.module.css';
import { readCatalog, money } from '@/lib/catalog';
function ProductDetail({ product }) {
  const [attributes, setAttributes] = useState(() => Object.fromEntries((product.skus[0]?.attributes || []).map(a => [a.key, a.value])));
  const [offerId, setOfferId] = useState(null);
  const sku = product.skus.find(s => product.variationAxes.every(axis => s.attributes.some(a => a.key === axis.key && a.value === attributes[axis.key])));
  const offer = sku?.offers.find(o => o._id === offerId) || sku?.buyBox;
  return <>
    <p className={styles.muted}>{product.brand}</p><h1>{product.name}</h1>
    <div className={styles.detail}>
      <section className={styles.card}>
        {product.media.length === 0 && <div className={styles.placeholder}>Chưa có ảnh</div>}
        {product.media.map(m => m.type.startsWith('video/') ? <video key={m.key} controls className={styles.media} src={m.url} /> :
          // eslint-disable-next-line @next/next/no-img-element
          <img key={m.key} src={m.url} alt={product.name} className={styles.media} />)}
        <p>{product.description}</p>
        <h2>Thông số kỹ thuật</h2><dl className={styles.specs}>{product.specs.map(s => <div key={s.key} style={{ display: 'contents' }}><dt>{s.key}</dt><dd>{String(s.value)} {s.unit}</dd></div>)}</dl>
        <h2>Chọn biến thể</h2><div className={styles.filters}>{product.variationAxes.map(axis => <label key={axis.key} className={styles.field}>{axis.key}
          <select value={attributes[axis.key] || ''} onChange={e => { setAttributes(prev => ({ ...prev, [axis.key]: e.target.value })); setOfferId(null); }}>
            <option value="" disabled>Chọn {axis.key}</option>{axis.values.map(v => <option key={v}>{v}</option>)}
          </select></label>)}</div>
        {!sku && <p>Chưa có biến thể với tổ hợp này.</p>}
        {sku && <><p className={styles.muted}>Mã SKU: {sku.barcode}</p><h2>So sánh người bán</h2><div className={styles.tableWrap}><table className={styles.table}>
          <thead><tr><th>Người bán</th><th>Giá + vận chuyển</th><th>Uy tín</th><th>Tồn kho</th><th>Lựa chọn</th></tr></thead>
          <tbody>{sku.offers.map(o => <tr key={o._id} className={o._id === offer?._id ? styles.winner : ''}>
            <td>{o.seller.name}{o._id === sku.buyBox?._id && <p className={styles.muted}>Đề xuất mặc định</p>}</td>
            <td>{money(o.priceMinor, o.currency)} + {money(o.shippingMinor, o.currency)}</td><td>{o.seller.reputation}/5</td><td>{o.stock}</td>
            <td><button onClick={() => setOfferId(o._id)} disabled={o._id === offer?._id}>Chọn</button></td>
          </tr>)}</tbody></table></div></>}
      </section>
      <aside className={styles.card} aria-live="polite">
        <h2>Ưu đãi đã chọn</h2>{offer ? <><p className={styles.price}>{money(offer.totalMinor, offer.currency)}</p>
          <p>Đã gồm phí vận chuyển.</p><p>Bán bởi <strong>{offer.seller.name}</strong></p><p>Còn {offer.stock} sản phẩm</p>
          <button disabled title="Giỏ hàng sẽ được bổ sung ở bước tiếp theo">Add to Cart</button><p className={styles.muted}>Chức năng giỏ hàng chưa khả dụng.</p>
        </> : <p>Hiện chưa có người bán còn hàng cho biến thể này.</p>}
      </aside>
    </div>
  </>;
}
function ProductPageContent() {
  const { id } = useParams();
  const [product, setProduct] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    readCatalog(`/products/${id}`, controller.signal).then(data => { setProduct(data.product); setError(''); })
      .catch(err => { if (err.name !== 'AbortError') setError(err.message); });
    return () => controller.abort();
  }, [id]);
  return <CatalogShell>{error ? <div role="alert" className={styles.error}>{error}</div> : product?._id === id ? <ProductDetail key={id} product={product} /> : <p role="status">Đang tải…</p>}</CatalogShell>;
}

export default function ProductPage() {
  return <Suspense fallback={<CatalogShell><p>Đang tải…</p></CatalogShell>}><ProductPageContent /></Suspense>;
}
