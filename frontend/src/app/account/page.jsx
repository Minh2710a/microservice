'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/context/CartContext';
import AmazonLogo from '@/components/AmazonLogo';
import NotificationBell from '@/components/notifications/NotificationBell';
import SessionsPanel from '@/components/account/SessionsPanel';
import AddressesPanel from '@/components/account/AddressesPanel';
import SellerPanel from '@/components/account/SellerPanel';
import AdminSellerReview from '@/components/account/AdminSellerReview';
import AdminDisputesPanel from '@/components/account/AdminDisputesPanel';
import VouchersPanel from '@/components/seller/VouchersPanel';
import styles from '@/components/account/account.module.css';

export default function AccountSettingsPage() {
  const router = useRouter();
  const { user, loading, signout } = useAuth();
  const { totalCount } = useCart();

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/signin?redirect=/account');
    }
  }, [loading, user, router]);

  return (
    <div className="site">
      <header className="site-header">
        <div className="header-inner">
          <Link href="/" className="brand" style={{ textDecoration: 'none' }}>
            <AmazonLogo width={110} height={34} />
          </Link>
          <nav aria-label="Main navigation">
            <Link href="/">Home</Link>
            <Link href="/products">Catalog</Link>
            <Link href="/checkout">Checkout{totalCount > 0 ? ` (${totalCount})` : ''}</Link>
            <Link href="/orders">Orders</Link>
            <Link href="/seller">Seller Central</Link>
            <Link href="/account" aria-current="page">Your account</Link>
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
          <span>/</span> Settings &amp; security
        </div>
        <h1 className="page-title">Settings &amp; security</h1>

        {loading || !user ? (
          <p className="muted" role="status">Checking session…</p>
        ) : (
          <>
            <section className={styles.section} aria-labelledby="profile-heading">
              <div className={styles.sectionHeader}>
                <h2 id="profile-heading">Profile</h2>
                <span className={styles.badge}>{user.role}</span>
              </div>
              <dl className={styles.profileGrid}>
                <div>
                  <dt>Full name</dt>
                  <dd>{user.full_name}</dd>
                </div>
                <div>
                  <dt>Email address</dt>
                  <dd>{user.email}</dd>
                </div>
              </dl>
            </section>

            <SessionsPanel />
            <AddressesPanel />
            {user.role === 'admin' ? (
              <>
                <AdminSellerReview />
                <AdminDisputesPanel />
                <VouchersPanel />
              </>
            ) : (
              <SellerPanel />
            )}
          </>
        )}
      </main>

      <footer className="site-footer">
        <span>Amazon Clone</span>
        <span>Microservices Commerce</span>
      </footer>
    </div>
  );
}

