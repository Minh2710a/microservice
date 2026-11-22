'use client';

import SearchBar from '@/components/search/SearchBar';
import FacetSidebar from '@/components/search/FacetSidebar';
import SearchResults from '@/components/search/SearchResults';

// TODO: lay q, brand, ram, minPrice, maxPrice tu URL roi goi searchProducts()
export default function SearchPage() {
  return (
    <main>
      <SearchBar />
      <div style={{ display: 'flex', gap: 24 }}>
        <FacetSidebar facets={{}} />
        <SearchResults products={[]} />
      </div>
    </main>
  );
}
