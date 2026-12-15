import axios from 'axios';

const USE_PROXY = process.env.NODE_ENV === 'production';
const AUTH_BASE_URL = USE_PROXY ? '' : (process.env.NEXT_PUBLIC_AUTH_API_URL || 'http://localhost:4001');

// In-memory access token storage
let currentAccessToken = null;

export const setAccessToken = (token) => {
  currentAccessToken = token;
};

export const getAccessToken = () => {
  return currentAccessToken;
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const performRefresh = async () => {
  // The backend rotates the refresh token on every call. If another request (another tab)
  // rotated it a split second ago it answers 409 REFRESH_IN_PROGRESS: the new cookie is
  // already on its way, so wait briefly and retry once with it.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      // Call refresh endpoint with credentials (cookie is sent automatically)
      const { data } = await axios.post(
        `${AUTH_BASE_URL}/api/auth/refresh`,
        {},
        { withCredentials: true }
      );
      setAccessToken(data.accessToken);
      return data;
    } catch (error) {
      const retryable = error.response?.data?.code === 'REFRESH_IN_PROGRESS';
      if (retryable && attempt === 0) {
        await sleep(500);
        continue;
      }
      throw error;
    }
  }
  return null;
};

// Single-flight: refresh tokens are single-use, so concurrent callers (AuthContext on mount,
// the 401 interceptor, React StrictMode double effects...) MUST share one request. Sending
// the same token twice would look like token theft to the backend.
let refreshPromise = null;

/**
 * Exchange the httpOnly refresh cookie for a new access token (and a rotated refresh cookie).
 * Resolves with { accessToken, user }.
 */
export const refreshSession = () => {
  if (!refreshPromise) {
    refreshPromise = performRefresh().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
};

/** True when the backend says this refresh token is definitely no longer valid. */
export const isSessionGone = (error) =>
  error?.response?.status === 401 || error?.response?.status === 404;

/**
 * Axios client for one backend service. Every service (auth, inventory, order) shares the
 * same access token and the same "401 -> refresh once -> retry" behaviour.
 */
export const createApiClient = (baseURL) => {
  const client = axios.create({
    baseURL,
    withCredentials: true, // Send httpOnly cookies (refreshToken) across origins
    headers: {
      'Content-Type': 'application/json',
    },
  });

  // Request Interceptor: Attach Bearer Access Token
  client.interceptors.request.use(
    (config) => {
      if (currentAccessToken && !config.headers.Authorization) {
        config.headers.Authorization = `Bearer ${currentAccessToken}`;
      }
      return config;
    },
    (error) => Promise.reject(error)
  );

  // Response Interceptor: Handle 401 and auto-call /api/auth/refresh
  client.interceptors.response.use(
    (response) => response,
    async (error) => {
      const originalRequest = error.config;

      // Skip refreshing if there's no response or it's not a 401
      if (!error.response || error.response.status !== 401) {
        return Promise.reject(error);
      }

      // Do not attempt refresh on auth endpoints to avoid infinite loops
      const requestUrl = originalRequest.url || '';
      if (
        requestUrl.includes('/api/auth/signin') ||
        requestUrl.includes('/api/auth/signup') ||
        requestUrl.includes('/api/auth/refresh')
      ) {
        return Promise.reject(error);
      }

      // If request was already retried once, fail immediately
      if (originalRequest._retry) {
        return Promise.reject(error);
      }
      originalRequest._retry = true;

      try {
        const { accessToken } = await refreshSession();

        // Retry original request with new token
        originalRequest.headers.Authorization = `Bearer ${accessToken}`;
        return client(originalRequest);
      } catch (refreshError) {
        // Only end the session when the backend says it is gone (not on 503 / network errors)
        if (isSessionGone(refreshError)) {
          setAccessToken(null);

          // Dispatch event so AuthContext or UI can react to session expiration
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('auth:session_expired'));
          }
        }

        return Promise.reject(refreshError);
      }
    }
  );

  return client;
};

// auth-service client (default export, used everywhere so far)
const api = createApiClient(AUTH_BASE_URL);

export default api;
