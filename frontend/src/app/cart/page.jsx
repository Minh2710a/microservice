'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import ShopHeader from '@/components/ShopHeader';
import PriceChangeAlert from '@/components/cart/PriceChangeAlert';
import CartItem from '@/components/cart/CartItem';
import SavedForLater from '@/components/cart/SavedForLater';
import FrequentlyBoughtTogether from '@/components/search/FrequentlyBoughtTogether';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/context/CartContext';
import { readCart, writeCart } from '@/lib/cartStore';
import { formatPrice } from '@/lib/format';
import styles from '@/components/shop.module.css';

// guest cung vao duoc trang nay, nen khong them /cart vao middleware.js
export default function CartPage() {
  const router = useRouter();
  const { user } = useAuth();
  const { items, saved, alerts, loading, error } = useCart();

  // tong tien tinh theo gia hien tai
  let subtotal = 0;
  let count = 0;
  for (const item of items) {
    subtotal += item.price * item.qty;
    count += item.qty;
  }

  const handleCheckout = () => {
    if (!user?.id) {
      router.push('/signin?redirect=/cart');
      return;
    }
    const nextCart = { ...readCart(user.id) };
    for (const item of items) {
      if (item.sku && item.qty > 0) {
        nextCart[item.sku] = Math.min(10, Math.max(1, Number(item.qty) || 1));
      }
    }
    writeCart(user.id, nextCart);
    router.push('/checkout');
  };

  return (
    <div className="site">
      <ShopHeader active="cart" />
      <main className="dashboard">
        <h1 className="page-title">Shopping Cart</h1>

        {loading && <p className={styles.muted}>Loading...</p>}
        {error && <div className={styles.alert}>{error}</div>}

        {alerts.map((alert) => (
          <PriceChangeAlert key={alert.type + '-' + alert.sku} alert={alert} />
        ))}

        <div className={`panel ${styles.list}`}>
          {!loading && items.length === 0 && (
            <p className={styles.row}>
              Your cart is empty. <Link href="/search">Search products</Link>
            </p>
          )}
          {items.map((item) => (
            <CartItem key={item.sku} item={item} />
          ))}
          {items.length > 0 && (
            <div className={styles.row} style={{ flexWrap: 'wrap' }}>
              <b>
                Subtotal ({count} items): {formatPrice(subtotal)}
              </b>
              <button type="button" className="button primary" onClick={handleCheckout}>
                Proceed to Checkout →
              </button>
            </div>
          )}
        </div>

        <SavedForLater items={saved} />

        {/* goi y theo san pham dau tien trong gio */}
        {items.length > 0 && <FrequentlyBoughtTogether productId={items[0].productId} />}
      </main>
    </div>
  );
}
