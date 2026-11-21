import { createApiClient } from '@/lib/axios';

const INVENTORY_BASE_URL = process.env.NEXT_PUBLIC_INVENTORY_API_URL || 'http://localhost:4004';
const ORDER_BASE_URL = process.env.NEXT_PUBLIC_ORDER_API_URL || 'http://localhost:4005';
const REVIEW_BASE_URL = process.env.NEXT_PUBLIC_REVIEW_API_URL || 'http://localhost:4006';

/** inventory-service (:4004) - products, live stock, flash-sale demo tools */
export const inventoryApi = createApiClient(INVENTORY_BASE_URL);

/** order-service (:4005) - checkout, orders, payments */
export const orderApi = createApiClient(ORDER_BASE_URL);

/** review-service (:4006) - reviews, rating stats, helpful votes, Q&A */
export const reviewApi = createApiClient(REVIEW_BASE_URL);
