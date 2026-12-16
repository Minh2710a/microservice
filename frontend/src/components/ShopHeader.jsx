'use client';

import Link from 'next/link';
import AmazonLogo from '@/components/AmazonLogo';
import NotificationBell from '@/components/notifications/NotificationBell';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/context/CartContext';
import { useUserCart } from '@/lib/cartStore';
import styles from '@/components/shop.module.css';

// Dung chung giao dien Liquid Glass navbar nhu PageShell va HomePage
export default function ShopHeader({ active }) {
  const { user, loading: authLoading, signout } = useAuth();
  const { items } = useCart();
  const { totalCount } = useUserCart(user?.id);

  // dem tong so luong trong cart-service (vd 2 cai A + 1 cai B = 3)
  let count = 0;
  for (const item of items) count += item.qty;

  return (
    <header className="site-header">
      <div className="header-inner">
        <Link href="/" className="brand" style={{ textDecoration: 'none' }}>
          <AmazonLogo width={110} height={34} />
        </Link>
        <nav aria-label="Main navigation">
          <Link href="/" aria-current={active === 'home' ? 'page' : undefined}>Home</Link>
          <Link href="/search" aria-current={active === 'search' ? 'page' : undefined}>Search</Link>
          <Link href="/cart" aria-current={active === 'cart' ? 'page' : undefined}>
            Cart {count > 0 && <span className={styles.badge}>{count}</span>}
          </Link>
          <Link href="/checkout" aria-current={active === 'checkout' ? 'page' : undefined}>
            Checkout{totalCount > 0 ? ` (${totalCount})` : ''}
          </Link>
          <Link href="/orders" aria-current={active === 'orders' ? 'page' : undefined}>Orders</Link>
          <Link href="/seller" aria-current={active === 'seller' ? 'page' : undefined}>Seller Central</Link>
          <Link href="/account" aria-current={active === 'account' ? 'page' : undefined}>Your account</Link>
        </nav>
        {user && <NotificationBell />}
        {authLoading ? (
          <span className="header-note" role="status">Checking session…</span>
        ) : user ? (
          <button className="header-button" onClick={signout}>Sign out ↗</button>
        ) : (
          <Link className="header-button" href="/signin">Sign in ↗</Link>
        )}
      </div>
    </header>
  );
}
