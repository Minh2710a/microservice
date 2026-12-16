'use client';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import styles from './catalog.module.css';
export default function CatalogShell({ children }) {
  const { user } = useAuth();
  return <div className={styles.shell}>
    <nav className={styles.nav} aria-label="Catalog navigation">
      <Link href="/">Amazon Clone</Link><Link href="/products">Sản phẩm</Link>
      {['admin','seller'].includes(user?.role) && <Link href="/catalog/manage">Quản lý catalog</Link>}
      <Link href={user ? '/' : '/signin'}>{user?.full_name || 'Đăng nhập'}</Link>
    </nav>
    <main className={styles.main}>{children}</main>
  </div>;
}
