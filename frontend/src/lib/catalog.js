import api from './axios';
const USE_PROXY = process.env.NODE_ENV === 'production';
export const CATALOG_URL = USE_PROXY ? '' : (process.env.NEXT_PUBLIC_CATALOG_API_URL || 'http://localhost:4002');
export async function readCatalog(path, signal) {
  const response = await fetch(`${CATALOG_URL}/api/catalog${path}`, { signal });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Không tải được sản phẩm');
  return data;
}
export async function writeCatalog(method, path, body) {
  const { data } = await api.request({ method, baseURL: CATALOG_URL, url: `/api/catalog${path}`, data: body, withCredentials: false });
  return data;
}
export const money = (minor, currency) => new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(minor / 100);
