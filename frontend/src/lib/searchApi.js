import axios from 'axios';

const USE_PROXY = process.env.NODE_ENV === 'production';
const SEARCH_BASE_URL = USE_PROXY ? '' : (process.env.NEXT_PUBLIC_SEARCH_API_URL || 'http://localhost:4003');

const searchClient = axios.create({ baseURL: SEARCH_BASE_URL });

// params: q, brand, ram, price (id khoang gia, cach nhau dau phay), page, limit
export const searchProducts = async (params) => {
  const res = await searchClient.get('/api/search', { params });
  return res.data;
};

export const fetchAutocomplete = async (q) => {
  const res = await searchClient.get('/api/search/autocomplete', { params: { q } });
  return res.data;
};

export const fetchTrending = async () => {
  const res = await searchClient.get('/api/search/trending');
  return res.data;
};

export const fetchFrequentlyBoughtTogether = async (productId) => {
  const res = await searchClient.get(`/api/search/recommendations/${productId}`);
  return res.data;
};
