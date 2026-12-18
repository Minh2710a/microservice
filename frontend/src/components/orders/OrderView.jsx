'use client';

import Link from 'next/link';
import { formatVnd } from '@/lib/format';
import { StatusBadge, SubOrderStepper } from './orderUi';
import ReturnSubOrderBox from './ReturnSubOrderBox';
import styles from './orders.module.css';

const formatDate = (iso) => (iso ? new Date(iso).toLocaleString() : '');

const addressLine = (a) =>
  a ? [a.address_line, a.ward, a.district, a.city, a.postal_code, a.country].filter(Boolean).join(', ') : '';

/** Read-only view of one order: packages per seller, items, tracking, audit trail. */
export default function OrderView({ order, onUpdated }) {
  return (
    <div className={styles.stack}>
      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <div>
            <div className={styles.code}>{order.order_code}</div>
            <p className={styles.hint}>Placed {formatDate(order.created_at)}{order.payment_method === 'qr' && ' · QR payment'}</p>
          </div>
          <StatusBadge status={order.status} />
        </div>

        {order.cancel_reason && ['CANCELLED', 'PAYMENT_FAILED', 'EXPIRED', 'OUT_OF_STOCK'].includes(order.status) && (
          <div className={`${styles.notice} ${styles.noticeInfo}`}>{order.cancel_reason}</div>
        )}

        <div className={styles.summaryRow}>
          <span>Items</span>
          <span>{formatVnd(order.subtotal_amount)}</span>
        </div>
        <div className={styles.summaryRow}>
          <span>Shipping ({order.sub_orders.length} package{order.sub_orders.length > 1 ? 's' : ''})</span>
          <span>{order.shipping_fee ? formatVnd(order.shipping_fee) : 'Free'}</span>
        </div>
        {order.discount_amount > 0 && (
          <div className={styles.summaryRow} style={{ color: '#25603a' }}>
            <span>
              Vouchers{' '}
              {order.vouchers?.map((v) => (
                <span key={v.code} className={`${styles.badge} ${styles.green}`} style={{ marginLeft: 4 }}>
                  {v.code}
                </span>
              ))}
            </span>
            <span>−{formatVnd(order.discount_amount)}</span>
          </div>
        )}
        <div className={`${styles.summaryRow} ${styles.summaryTotal}`}>
          <span>Total</span>
          <span>{formatVnd(order.total_amount)}</span>
        </div>

        <p className={styles.hint} style={{ marginTop: 14 }}>
          Deliver to <strong>{order.shipping_address?.recipient_name}</strong> · {order.shipping_address?.phone}
          <br />
          {addressLine(order.shipping_address)}
        </p>
      </section>

      {order.sub_orders.map((sub) => (
        <section key={sub.id} className={styles.card}>
          <div className={styles.cardHeader}>
            <div>
              <div className={styles.sellerName}>Sold &amp; shipped by {sub.seller_name}</div>
              <p className={styles.hint}>
                {sub.sub_order_code}
                {sub.tracking_number ? ` · ${sub.carrier || 'Carrier'}: ${sub.tracking_number}` : ''}
              </p>
            </div>
            <StatusBadge status={sub.status} />
          </div>

          <SubOrderStepper status={sub.status} />

          {sub.items.map((item) => (
            <div key={item.id} className={styles.line}>
              <div className={styles.lineMain}>
                <div className={styles.title}>
                  <Link href={`/products/${item.spu_id}`}>{item.product_title}</Link>
                  {sub.status === 'DELIVERED' && (
                    <Link className={`${styles.badge} ${styles.green}`} href={`/products/${item.spu_id}#reviews`}>
                      Write a review
                    </Link>
                  )}
                </div>
                <div className={styles.meta}>
                  {item.variant_label ? `${item.variant_label} · ` : ''}
                  {formatVnd(item.unit_price)} × {item.quantity}
                </div>
              </div>
              <div className={styles.price}>{formatVnd(item.line_total)}</div>
            </div>
          ))}

          <div className={styles.summaryRow}>
            <span>Shipping</span>
            <span>{sub.shipping_fee ? formatVnd(sub.shipping_fee) : 'Free'}</span>
          </div>
          {sub.discount_amount > 0 && (
            <div className={styles.summaryRow} style={{ color: '#25603a' }}>
              <span>Voucher discount</span>
              <span>−{formatVnd(sub.discount_amount)}</span>
            </div>
          )}

          {sub.history.length > 0 && (
            <ul className={styles.timeline}>
              {sub.history.map((h, index) => (
                <li key={`${h.created_at}-${index}`}>
                  {formatDate(h.created_at)} — <strong>{h.to_status}</strong>
                  {h.note ? ` (${h.note})` : ''}
                </li>
              ))}
            </ul>
          )}

          <ReturnSubOrderBox subOrder={sub} onUpdated={onUpdated} />
        </section>
      ))}

      {order.saga_log?.length > 0 && (
        <section className={styles.card}>
          <details>
            <summary style={{ cursor: 'pointer', fontWeight: 600, fontSize: 13 }}>
              Saga log (how the distributed transaction ran)
            </summary>
            <div className={styles.sagaLog}>
              {order.saga_log.map((entry, index) => (
                <div key={`${entry.created_at}-${index}`}>
                  {new Date(entry.created_at).toLocaleTimeString()} {entry.step_name} → {entry.status}
                  {entry.error_message ? ` (${entry.error_message})` : ''}
                </div>
              ))}
            </div>
          </details>
        </section>
      )}
    </div>
  );
}
