'use client';

import { useEffect, useState } from 'react';
import useDebounce from '@/hooks/useDebounce';
import { fetchAutocomplete, fetchTrending } from '@/lib/searchApi';
import styles from '@/components/shop.module.css';

export default function SearchBar({ initialQuery = '', onSearch }) {
  const [query, setQuery] = useState(initialQuery);
  const [focused, setFocused] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const [trending, setTrending] = useState([]);
  const debouncedQuery = useDebounce(query, 200);

  // URL doi (vd bam back) thi o input cung doi theo
  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  // trending chi can lay 1 lan
  useEffect(() => {
    fetchTrending()
      .then((res) => setTrending(res.trending.map((t) => t.keyword)))
      .catch(() => setTrending([]));
  }, []);

  // goi y theo chu dang go, da debounce 200ms
  useEffect(() => {
    const text = debouncedQuery.trim();
    if (text.length < 2) {
      setSuggestions([]);
      return;
    }

    let ignore = false;
    fetchAutocomplete(text)
      .then((res) => {
        if (!ignore) setSuggestions(res.suggestions);
      })
      .catch(() => {
        if (!ignore) setSuggestions([]);
      });
    return () => {
      ignore = true;
    };
  }, [debouncedQuery]);

  // chua go thi hien trending, dang go thi hien goi y
  const list = query.trim() ? suggestions : trending;

  const search = (value) => {
    setQuery(value);
    setFocused(false);
    onSearch(value);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    search(query);
  };

  return (
    <div className={styles.searchBox}>
      <form onSubmit={handleSubmit}>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder="Search products"
        />
        <button type="submit" className="button primary">
          Search
        </button>
      </form>

      {focused && list.length > 0 && (
        <ul className={styles.dropdown}>
          {!query.trim() && <li className={styles.dropdownTitle}>Trending searches</li>}
          {list.map((s) => (
            // dung onMouseDown vi onClick chay sau onBlur, list bi an truoc
            <li key={s} onMouseDown={() => search(s)}>
              {s}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
