/** Human readable message from an axios error (server `message`, rate-limit hint, fallback). */
export const getErrorMessage = (error, fallback = 'Something went wrong. Please try again.') => {
  const data = error?.response?.data;
  if (data?.message) return data.message;
  if (!error?.response) return 'Unable to reach the server. Please check your connection.';
  return fallback;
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


// 15990000 -> "15.990.000đ"
export const formatPrice = (price) => Number(price || 0).toLocaleString('vi-VN') + 'đ';
