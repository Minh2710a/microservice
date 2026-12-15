import { createApiClient } from '@/lib/axios';

const USE_PROXY = process.env.NODE_ENV === 'production';
const INVENTORY_BASE_URL = USE_PROXY ? '' : (process.env.NEXT_PUBLIC_INVENTORY_API_URL || 'http://localhost:4008');
const ORDER_BASE_URL = USE_PROXY ? '' : (process.env.NEXT_PUBLIC_ORDER_API_URL || 'http://localhost:4005');
const REVIEW_BASE_URL = USE_PROXY ? '' : (process.env.NEXT_PUBLIC_REVIEW_API_URL || 'http://localhost:4006');
const NOTIFICATION_REST_URL = USE_PROXY ? '' : (process.env.NEXT_PUBLIC_NOTIFICATION_API_URL || 'http://localhost:4007');
export const NOTIFICATION_BASE_URL = process.env.NEXT_PUBLIC_NOTIFICATION_API_URL || 'http://localhost:4007';

/** inventory-service (:4008) - products, live stock, flash-sale demo tools */
export const inventoryApi = createApiClient(INVENTORY_BASE_URL);

/** order-service (:4005) - checkout, orders, payments */
export const orderApi = createApiClient(ORDER_BASE_URL);

/** review-service (:4006) - reviews, rating stats, helpful votes, Q&A */
export const reviewApi = createApiClient(REVIEW_BASE_URL);

/** notification-service (:4007) - real-time SSE alerts & back-in-stock watchlist */
export const notificationApi = createApiClient(NOTIFICATION_REST_URL);
