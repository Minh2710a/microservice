'use client';

import { useState } from 'react';
import useDebounce from '@/hooks/useDebounce';

// TODO: focus thi hien trending, go thi goi fetchAutocomplete(debouncedQuery)
// submit thi chuyen sang /search?q=...
export default function SearchBar() {
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounce(query, 200);

  return (
    <form>
      <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search products" />
    </form>
  );
}
