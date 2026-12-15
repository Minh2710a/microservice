import axios from 'axios';
import { getAccessToken } from '@/lib/axios';

const USE_PROXY = process.env.NODE_ENV === 'production';
const CART_BASE_URL = USE_PROXY ? '' : (process.env.NEXT_PUBLIC_CART_API_URL || 'http://localhost:4004');

// withCredentials de gui kem cookie guest
const cartClient = axios.create({
  baseURL: CART_BASE_URL,
  withCredentials: true,
});

// co token thi gan vao, guest thi chi dung cookie
cartClient.interceptors.request.use((config) => {
  const token = getAccessToken();
  if (token) {
    config.headers.Authorization = 'Bearer ' + token;
  }
  return config;
});

export const getCart = async () => {
  const res = await cartClient.get('/api/cart');
  return res.data;
};

export const addItem = async (item) => {
  const res = await cartClient.post('/api/cart/items', item);
  return res.data;
};

export const updateItemQty = async (sku, qty) => {
  const res = await cartClient.patch(`/api/cart/items/${sku}`, { qty });
  return res.data;
};

export const removeItem = async (sku) => {
  const res = await cartClient.delete(`/api/cart/items/${sku}`);
  return res.data;
};

export const clearCart = async () => {
  const res = await cartClient.delete('/api/cart');
  return res.data;
};

// goi sau khi dang nhap
export const mergeGuestCart = async () => {
  const res = await cartClient.post('/api/cart/merge');
  return res.data;
};

export const saveForLater = async (sku) => {
  const res = await cartClient.post(`/api/cart/items/${sku}/save-for-later`);
  return res.data;
};

export const moveToCart = async (sku) => {
  const res = await cartClient.post(`/api/cart/saved/${sku}/move-to-cart`);
  return res.data;
};

export const removeSavedItem = async (sku) => {
  const res = await cartClient.delete(`/api/cart/saved/${sku}`);
  return res.data;
};

export const acceptPriceChanges = async () => {
  const res = await cartClient.post('/api/cart/accept-price-changes');
  return res.data;
};
