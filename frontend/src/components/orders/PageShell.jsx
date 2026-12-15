'use client';

import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/context/CartContext';
import AmazonLogo from '@/components/AmazonLogo';
import NotificationBell from '@/components/notifications/NotificationBell';

/** Shared Liquid Glass header + footer for all storefront & account pages. */
export default function PageShell({ active, breadcrumb, title, children }) {
  const { user, signout } = useAuth();
  const { totalCount } = useCart();

  return (
    <div className="site">
      <header className="site-header">
        <div className="header-inner">
          <Link href="/" className="brand" style={{ textDecoration: 'none' }}>
            <AmazonLogo width={110} height={34} />
          </Link>
          <nav aria-label="Main navigation">
            <Link href="/" aria-current={active === 'home' ? 'page' : undefined}>Home</Link>
            <Link href="/products" aria-current={active === 'catalog' ? 'page' : undefined}>Catalog</Link>
            <Link href="/checkout" aria-current={active === 'checkout' ? 'page' : undefined}>
              Checkout{totalCount > 0 ? ` (${totalCount})` : ''}
            </Link>
            <Link href="/orders" aria-current={active === 'orders' ? 'page' : undefined}>Orders</Link>
            <Link href="/seller" aria-current={active === 'seller' ? 'page' : undefined}>Seller Central</Link>
            <Link href="/account" aria-current={active === 'account' ? 'page' : undefined}>Your account</Link>
          </nav>
          {user && <NotificationBell />}
          {user ? (
            <button className="header-button" onClick={signout}>Sign out ↗</button>
          ) : (
            <Link className="header-button" href="/signin">Sign in ↗</Link>
          )}
        </div>
      </header>

      <main className="dashboard">
        <div className="breadcrumb">
          <Link href="/">Home</Link>
          <span>/</span> {breadcrumb}
        </div>
        <h1 className="page-title">{title}</h1>
        {children}
      </main>

      <footer className="site-footer">
        <span>Amazon Clone</span>
        <span>Microservices Commerce</span>
      </footer>
    </div>
  );
}
