'use client';

import { useEffect, useState } from 'react';
import { fetchFrequentlyBoughtTogether } from '@/lib/searchApi';
import SearchResults from '@/components/search/SearchResults';
import styles from '@/components/shop.module.css';

// "Frequently bought together", lay tu search-service (job build-fbt tinh san)
export default function FrequentlyBoughtTogether({ productId, title = 'Frequently bought together' }) {
  const [products, setProducts] = useState([]);

  useEffect(() => {
    if (!productId) return;
    let ignore = false;
    fetchFrequentlyBoughtTogether(productId)
      .then((res) => {
        if (!ignore) setProducts(res.products);
      })
      .catch(() => {
        if (!ignore) setProducts([]);
      });
    return () => {
      ignore = true;
    };
  }, [productId]);

  // khong co goi y thi khong hien gi
  if (products.length === 0) return null;

  return (
    <section className={styles.section}>
      <h2>{title}</h2>
      <SearchResults products={products} />
    </section>
  );
}
