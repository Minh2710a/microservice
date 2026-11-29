'use client';

import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import AmazonLogo from '@/components/AmazonLogo';
import NotificationBell from '@/components/notifications/NotificationBell';

/** Header + footer shared by the shopping pages (checkout, orders). */
export default function PageShell({ active, breadcrumb, title, children }) {
  const { user, signout } = useAuth();

  return (
    <div className="site">
      <header className="site-header">
        <div className="header-inner">
          <div className="brand">
            <AmazonLogo width={110} height={34} />
            <span className="brand-label">PROJECT PREVIEW</span>
          </div>
          <nav aria-label="Main navigation">
            <Link href="/">Your account</Link>
            <Link href="/account">Settings</Link>
            {(user?.role === 'seller' || user?.role === 'admin') && (
              <Link href="/seller" aria-current={active === 'seller' ? 'page' : undefined}>Seller Central</Link>
            )}
            <Link href="/orders" aria-current={active === 'orders' ? 'page' : undefined}>Orders</Link>
            <Link href="/checkout" aria-current={active === 'checkout' ? 'page' : undefined}>Checkout</Link>
          </nav>
          {user && <NotificationBell />}
          {user && (
            <button className="header-button" onClick={signout}>Sign out ↗</button>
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
        <span>Authentication preview · Week 1</span>
      </footer>
    </div>
  );
}
