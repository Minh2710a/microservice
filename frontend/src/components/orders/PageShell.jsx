'use client';

import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import AmazonLogo from '@/components/AmazonLogo';
import NotificationBell from '@/components/notifications/NotificationBell';

/** Header + footer shared by the shopping & seller pages (checkout, orders, seller, product). */
export default function PageShell({ active, breadcrumb, title, children }) {
  const { user, signout } = useAuth();

  return (
    <div className="site">
      <header className="site-header">
        <div className="header-inner">
          <Link href="/" className="brand" style={{ textDecoration: 'none' }}>
            <AmazonLogo width={110} height={34} />
          </Link>
          <nav aria-label="Main navigation">
            <Link href="/checkout" aria-current={active === 'checkout' ? 'page' : undefined}>Checkout</Link>
            <Link href="/orders" aria-current={active === 'orders' ? 'page' : undefined}>Orders</Link>
            <Link href="/seller" aria-current={active === 'seller' ? 'page' : undefined}>Seller Central</Link>
            <Link href="/account" aria-current={active === 'account' ? 'page' : undefined}>Settings</Link>
            <Link href="/" aria-current={active === 'home' ? 'page' : undefined}>Your account</Link>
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
          <Link href="/">Your account</Link>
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
