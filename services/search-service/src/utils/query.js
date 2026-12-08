// chuan hoa chuoi tim kiem: bo khoang trang thua, viet thuong, toi da 100 ky tu
export const normalizeQuery = (raw = '') => {
  return String(raw).trim().replace(/\s+/g, ' ').toLowerCase().slice(0, 100);
};

// page >= 1, limit tu 1 den 50
export const parsePagination = ({ page = 1, limit = 20 } = {}) => {
  let p = Number(page) || 1;
  let l = Number(limit) || 20;
  if (p < 1) p = 1;
  if (l < 1) l = 1;
  if (l > 50) l = 50;
  return { page: p, limit: l };
};

// "Dell,Asus" hoac ?brand=Dell&brand=Asus -> ['Dell', 'Asus']
export const parseList = (value) => {
  if (!value) return [];
  const arr = Array.isArray(value) ? value : String(value).split(',');
  return arr.map((v) => String(v).trim()).filter((v) => v !== '').slice(0, 20);
};
