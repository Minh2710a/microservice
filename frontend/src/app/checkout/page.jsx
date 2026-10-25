'use client';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import AmazonLogo from '@/components/AmazonLogo';
export default function Page() {
 const { user, loading, signout } = useAuth();
 return <div className="site"><header className="site-header"><div className="header-inner"><div className="brand"><AmazonLogo width={110} height={34}/><span className="brand-label">PROJECT PREVIEW</span></div><nav aria-label="Main navigation"><Link href="/">Your account</Link><Link href="/orders">Orders</Link><Link href="/checkout">Checkout</Link></nav>{user && <button className="header-button" onClick={signout}>Sign out ↗</button>}</div></header><main className="dashboard"><div className="breadcrumb"><Link href="/">Your account</Link><span>/</span> Checkout</div><h1 className="page-title">Checkout</h1><section className="panel placeholder"><span className="placeholder-symbol" aria-hidden="true">▱</span><p className="eyebrow">PROJECT PREVIEW</p><h2>Checkout will live here</h2><p>This is a checkout preview. Shipping, payments, and order placement are not connected yet.</p>{loading ? <p role="status">Checking session…</p> : user ? <p className="signed-in-note">Signed in as {user.full_name} · {user.email}</p> : <Link className="text-link" href="/signin?redirect=/checkout">Sign in to continue →</Link>}<Link className="button primary" href="/">Back to your account →</Link></section></main><footer className="site-footer"><span>Amazon Clone</span><span>Authentication preview · Week 1</span></footer></div>;
}
