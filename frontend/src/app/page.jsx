'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import api from '@/lib/axios';
import AmazonLogo from '@/components/AmazonLogo';
import NotificationBell from '@/components/notifications/NotificationBell';

export default function HomePage() {
  const { user, loading, signout, checkAuth } = useAuth();
  const [apiResponse, setApiResponse] = useState(null);
  const [testingApi, setTestingApi] = useState(false);
  const handleTestGetMe = async () => {
    setTestingApi(true);
    try { const res = await api.get('/api/auth/me'); setApiResponse(res.data); }
    catch (err) { setApiResponse({ message: err.response?.data?.message || 'Unable to connect to the authentication service.' }); }
    finally { setTestingApi(false); }
  };
  const handleTestRefresh = async () => {
    setTestingApi(true);
    try { await checkAuth(); setApiResponse({ message: 'Session check completed.' }); }
    finally { setTestingApi(false); }
  };
  return <div className="site">
    <header className="site-header"><div className="header-inner">
      <div className="brand"><AmazonLogo width={110} height={34}/><span className="brand-label">PROJECT PREVIEW</span></div>
      <nav aria-label="Main navigation"><Link href="/" aria-current="page">Your account</Link><Link href="/orders">Orders</Link><Link href="/checkout">Checkout</Link></nav>
      {user && <NotificationBell />}
      {loading ? <span className="header-note" role="status">Checking session…</span> : user ? <button className="header-button" onClick={signout}>Sign out ↗</button> : <Link className="header-button" href="/signin">Sign in ↗</Link>}
    </div></header>
    <main className="dashboard">
      <div className="breadcrumb">Home <span>/</span> Your account</div>
      <section className="hero"><div className="hero-copy"><p className="eyebrow">A LITTLE MORE PERSONAL</p><h1>{user ? <>Welcome back,<br/>{user.full_name}.</> : <>Your account.<br/>One place.</>}</h1><p className="hero-description">{user ? 'Your account details and session, together in one simple place.' : 'Sign in or create an account to get started with your Amazon Clone experience.'}</p>
      {!loading && !user && <div className="button-row"><Link className="button primary" href="/signin">Sign in to your account <span>→</span></Link><Link className="text-link" href="/signup">Create an account ↗</Link></div>}
      {user && <span className="status"><i/> Signed in</span>}</div>
      <div className="hero-art" aria-hidden="true"><div className="art-orbit"/><div className="account-card"><div className="avatar">{user?.full_name?.charAt(0)?.toUpperCase() || 'a'}</div><div className="art-line"/><div className="art-line short"/><span className="art-check">✓</span></div><span className="art-caption">MADE FOR YOU</span></div></section>
      <section className="account-grid" aria-labelledby="overview-heading"><div className="panel profile-panel"><div className="panel-heading"><h2 id="overview-heading">Account overview</h2><span className="small-tag">{loading ? 'Loading' : user ? 'Active session' : 'Guest'}</span></div>
      {loading ? <p className="muted" role="status">Loading your account…</p> : user ? <dl className="profile-details"><div><dt>Full name</dt><dd>{user.full_name}</dd></div><div><dt>Email address</dt><dd>{user.email}</dd></div><div><dt>Account role</dt><dd className="capitalize">{user.role}</dd></div><div><dt>User ID</dt><dd className="user-id">{user.id}</dd></div></dl> : <div className="guest-content"><div className="profile-symbol" aria-hidden="true">◎</div><h3>Make yourself at home</h3><p>Your account details will appear here once you sign in.</p><Link className="text-link" href="/signin">Sign in to continue →</Link></div>}
      </div><div className="destination-stack"><Link href="/account" className="destination"><span className="destination-icon" aria-hidden="true">◎</span><div><h2>Settings & security</h2><p>Devices, addresses and selling</p></div><span className="arrow">↗</span></Link><Link href="/orders" className="destination"><span className="destination-icon" aria-hidden="true">▤</span><div><h2>Your orders</h2><p>View the orders page</p></div><span className="arrow">↗</span></Link><Link href="/checkout" className="destination"><span className="destination-icon" aria-hidden="true">▱</span><div><h2>Checkout</h2><p>View the checkout preview</p></div><span className="arrow">↗</span></Link><div className="preview-note"><span className="eyebrow">THE STARTING POINT</span><p>Authentication is connected to your existing service. Orders and checkout are placeholders.</p></div></div></section>
      <details className="session-tools"><summary>Session tools <span>Existing authentication endpoints</span></summary><div className="tools-body"><div className="button-row"><button className="button secondary" onClick={handleTestGetMe} disabled={testingApi || loading || !user}>Get current user</button><button className="button secondary" onClick={handleTestRefresh} disabled={testingApi || loading}>Check session</button></div>{testingApi && <p role="status">Checking…</p>}{apiResponse && <pre aria-live="polite">{JSON.stringify(apiResponse, null, 2)}</pre>}</div></details>
    </main><footer className="site-footer"><span>Amazon Clone</span><span>Authentication preview · Week 1</span></footer>
  </div>;
}
