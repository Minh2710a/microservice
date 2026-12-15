'use client';

import Link from 'next/link';
import AmazonLogo from '@/components/AmazonLogo';
import { useCart } from '@/context/CartContext';
import styles from '@/components/shop.module.css';

// header giong cac trang khac, them link search va cart
export default function ShopHeader() {
  const { items } = useCart();

  // dem tong so luong, vd 2 cai A + 1 cai B = 3
  let count = 0;
  for (const item of items) count += item.qty;

  return (
    <header className="site-header">
      <div className="header-inner">
        <div className="brand">
          <AmazonLogo width={110} height={34} />
          <span className="brand-label">PROJECT PREVIEW</span>
        </div>
        <nav>
          <Link href="/">Home</Link>
          <Link href="/search">Search</Link>
          <Link href="/cart">
            Cart {count > 0 && <span className={styles.badge}>{count}</span>}
          </Link>
          <Link href="/checkout">Checkout</Link>
          <Link href="/orders">Orders</Link>
          <Link href="/account">Your account</Link>
        </nav>
      </div>
    </header>
  );
}
