'use client';

import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import AmazonLogo from '@/components/AmazonLogo';
import NotificationBell from '@/components/notifications/NotificationBell';

export default function HomePage() {
  const { user, loading, signout } = useAuth();

  return (
    <div className="site">
      <header className="site-header">
        <div className="header-inner">
          <Link href="/" className="brand" style={{ textDecoration: 'none' }}>
            <AmazonLogo width={110} height={34} />
          </Link>
          <nav aria-label="Main navigation">
            <Link href="/checkout">Checkout</Link>
            <Link href="/orders">Orders</Link>
            <Link href="/seller">Seller Central</Link>
            <Link href="/account">Settings</Link>
            <Link href="/" aria-current="page">Your account</Link>
          </nav>
          {user && <NotificationBell />}
          {loading ? (
            <span className="header-note" role="status">Checking session…</span>
          ) : user ? (
            <button className="header-button" onClick={signout}>Sign out ↗</button>
          ) : (
            <Link className="header-button" href="/signin">Sign in ↗</Link>
          )}
        </div>
      </header>

      <main className="dashboard">
        <div className="breadcrumb">Home <span>/</span> Your account</div>
        <section className="hero">
          <div className="hero-copy">
            <p className="eyebrow">A LITTLE MORE PERSONAL</p>
            <h1>
              {user ? (
                <>Welcome back,<br />{user.full_name}.</>
              ) : (
                <>Your account.<br />One place.</>
              )}
            </h1>
            <p className="hero-description">
              {user
                ? 'Manage your orders, delivery addresses, security settings, and seller storefront in one place.'
                : 'Sign in or create an account to get started with your Amazon Clone experience.'}
            </p>
            {!loading && !user && (
              <div className="button-row">
                <Link className="button primary" href="/signin">Sign in to your account <span>→</span></Link>
                <Link className="text-link" href="/signup">Create an account ↗</Link>
              </div>
            )}
            {user && <span className="status"><i /> Signed in</span>}
          </div>
          <div className="hero-art" aria-hidden="true">
            <div className="art-orbit" />
            <div className="account-card">
              <div className="avatar">{user?.full_name?.charAt(0)?.toUpperCase() || 'a'}</div>
              <div className="art-line" />
              <div className="art-line short" />
              <span className="art-check">✓</span>
            </div>
            <span className="art-caption">MADE FOR YOU</span>
          </div>
        </section>

        <section className="account-grid" aria-labelledby="overview-heading">
          <div className="panel profile-panel">
            <div className="panel-heading">
              <h2 id="overview-heading">Account overview</h2>
              <span className="small-tag">{loading ? 'Loading' : user ? 'Active session' : 'Guest'}</span>
            </div>
            {loading ? (
              <p className="muted" role="status">Loading your account…</p>
            ) : user ? (
              <dl className="profile-details">
                <div><dt>Full name</dt><dd>{user.full_name}</dd></div>
                <div><dt>Email address</dt><dd>{user.email}</dd></div>
                <div><dt>Account role</dt><dd className="capitalize">{user.role}</dd></div>
                <div><dt>User ID</dt><dd className="user-id">{user.id}</dd></div>
              </dl>
            ) : (
              <div className="guest-content">
                <div className="profile-symbol" aria-hidden="true">◎</div>
                <h3>Make yourself at home</h3>
                <p>Your account details will appear here once you sign in.</p>
                <Link className="text-link" href="/signin">Sign in to continue →</Link>
              </div>
            )}
          </div>

          <div className="destination-stack">
            <Link href="/checkout" className="destination">
              <span className="destination-icon" aria-hidden="true">▱</span>
              <div><h2>Checkout</h2><p>Browse products, apply vouchers &amp; place orders</p></div>
              <span className="arrow">↗</span>
            </Link>
            <Link href="/orders" className="destination">
              <span className="destination-icon" aria-hidden="true">▤</span>
              <div><h2>Your orders</h2><p>Track deliveries, returns &amp; A-to-Z claims</p></div>
              <span className="arrow">↗</span>
            </Link>
            <Link href="/seller" className="destination">
              <span className="destination-icon" aria-hidden="true">✦</span>
              <div><h2>Seller Central</h2><p>Revenue dashboard, fulfilment, stock &amp; shop vouchers</p></div>
              <span className="arrow">↗</span>
            </Link>
            <Link href="/account" className="destination">
              <span className="destination-icon" aria-hidden="true">◎</span>
              <div><h2>Settings &amp; security</h2><p>Devices, addresses, seller application &amp; admin tools</p></div>
              <span className="arrow">↗</span>
            </Link>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <span>Amazon Clone</span>
        <span>Microservices Commerce</span>
      </footer>
    </div>
  );
}
