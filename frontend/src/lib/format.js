/** Human readable message from an axios error (server `message`, rate-limit hint, fallback). */
export const getErrorMessage = (error, fallback = 'Something went wrong. Please try again.') => {
  const data = error?.response?.data;
  if (data?.message) return data.message;
  if (!error?.response) return 'Unable to reach the server. Please check your connection.';
  return fallback;
};

/** 34990000 -> "34,990,000 VND" */
export const formatVnd = (amount) =>
  `${new Intl.NumberFormat('en-US').format(Math.round(Number(amount) || 0))} VND`;

/** Remaining time as "14:59" (never negative). */
export const formatCountdown = (ms) => {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
};

/** "just now", "5 minutes ago", "3 hours ago", "2 days ago" */
export const timeAgo = (isoString) => {
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(isoString).getTime()) / 1000));
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} minute${minutes > 1 ? 's' : ''} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours > 1 ? 's' : ''} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days > 1 ? 's' : ''} ago`;
};


// 15990000 -> "15,990,000 VND"
export const formatPrice = (price) => Number(price || 0).toLocaleString('en-US') + ' VND';
