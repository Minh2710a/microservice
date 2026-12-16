export const mockEnabled = () =>
  process.env.NODE_ENV !== 'production' && process.env.ENABLE_DEMO_ENDPOINTS !== 'false';
