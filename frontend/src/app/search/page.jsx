'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import ShopHeader from '@/components/ShopHeader';
import SearchBar from '@/components/search/SearchBar';
import FacetSidebar from '@/components/search/FacetSidebar';
import SearchResults from '@/components/search/SearchResults';
import { searchProducts } from '@/lib/searchApi';
import { useCart } from '@/context/CartContext';
import { getErrorMessage } from '@/lib/format';
import styles from '@/components/shop.module.css';

const LIMIT = 12;

// "Dell,Asus" -> ['Dell', 'Asus']
const toList = (value) => (value ? value.split(',').filter((v) => v !== '') : []);

// filter de tren URL (?q=&category=&brand=&price=&page=) de refresh hay gui link van giu nguyen
function SearchContent() {
  const router = useRouter();
  const params = useSearchParams();
  const { error: cartError } = useCart();

  const q = params.get('q') || '';
  const page = Number(params.get('page')) || 1;
  const category = params.get('category') || '';
  const brand = params.get('brand') || '';
  const price = params.get('price') || '';
  const selected = { category: toList(category), brand: toList(brand), price: toList(price) };

  const [data, setData] = useState({ products: [], facets: { category: [], brand: [], price: [] }, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    // bien nay de bo ket qua cu neu user doi filter nhanh qua
    let ignore = false;
    setLoading(true);

    searchProducts({ q, category, brand, price, page, limit: LIMIT })
      .then((res) => {
        if (ignore) return;
        setData(res);
        setError('');
      })
      .catch((err) => {
        if (!ignore) setError(getErrorMessage(err));
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });

    return () => {
      ignore = true;
    };
  }, [q, category, brand, price, page]);

  // doi URL, bo may param rong cho gon
  const updateUrl = (next) => {
    const sp = new URLSearchParams();
    for (const key in next) {
      if (next[key]) sp.set(key, next[key]);
    }
    router.push('/search?' + sp.toString());
  };

  // tim moi thi bo het filter, ve trang 1
  const handleSearch = (text) => updateUrl({ q: text.trim() });

  const handleFilter = (sel) =>
    updateUrl({
      q,
      category: sel.category.join(','),
      brand: sel.brand.join(','),
      price: sel.price.join(','),
    });

  const goPage = (p) => updateUrl({ q, category, brand, price, page: p > 1 ? p : '' });

  const totalPages = Math.ceil(data.total / LIMIT);

  return (
    <main className="dashboard">
      <h1 className="page-title">Search</h1>

      <SearchBar initialQuery={q} onSearch={handleSearch} />

      {error && <div className={styles.alert}>{error}</div>}
      {cartError && <div className={styles.alert}>{cartError}</div>}

      <div className={styles.layout}>
        <FacetSidebar facets={data.facets} selected={selected} onChange={handleFilter} />
        <div>
          <p className={styles.muted}>
            {loading ? 'Loading...' : `${data.total} results${q ? ` for "${q}"` : ''}`}
          </p>
          <SearchResults products={data.products} />

          {totalPages > 1 && (
            <div className={styles.actions}>
              <button className="button secondary" disabled={page <= 1} onClick={() => goPage(page - 1)}>
                Prev
              </button>
              <span>
                Page {page} / {totalPages}
              </span>
              <button
                className="button secondary"
                disabled={page >= totalPages}
                onClick={() => goPage(page + 1)}
              >
                Next
              </button>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}

// useSearchParams phai nam trong Suspense thi next build moi chiu
export default function SearchPage() {
  return (
    <div className="site">
      <ShopHeader active="search" />
      <Suspense fallback={<main className="dashboard">Loading...</main>}>
        <SearchContent />
      </Suspense>
    </div>
  );
}
