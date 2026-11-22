'use client';

import { useEffect, useState } from 'react';

// cho nguoi dung ngung go 1 luc roi moi cap nhat gia tri
export default function useDebounce(value, delay = 200) {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);

  return debounced;
}
