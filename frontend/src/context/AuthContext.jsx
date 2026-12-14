'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import api, { setAccessToken, refreshSession, isSessionGone } from '@/lib/axios';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [accessTokenState, setAccessTokenState] = useState(null);
  const [loading, setLoading] = useState(true);

  // Set or clear the auth_session cookie for Next.js middleware detection
  const setAuthSessionCookie = (active) => {
    if (typeof document !== 'undefined') {
      const secureFlag = window.location.protocol === 'https:' ? '; Secure' : '';
      if (active) {
        document.cookie = `auth_session=1; path=/; max-age=604800; SameSite=Lax${secureFlag}`;
      } else {
        document.cookie = `auth_session=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; max-age=0; SameSite=Lax${secureFlag}`;
      }
    }
  };

  // Attempt to restore session on page mount (only if session indicator exists)
  const checkAuth = useCallback(async () => {
    const hasSession =
      typeof document !== 'undefined' &&
      document.cookie.includes('auth_session=1');

    if (!hasSession) {
      setAccessToken(null);
      setAccessTokenState(null);
      setUser(null);
      setLoading(false);
      return;
    }

    try {
      // Attempt to refresh token using the httpOnly cookie (shared, single-flight request)
      const data = await refreshSession();
      if (data?.accessToken && data?.user) {
        setAccessToken(data.accessToken);
        setAccessTokenState(data.accessToken);
        setUser(data.user);
        setAuthSessionCookie(true);
      }
    } catch (error) {
      // Not logged in or expired / revoked refresh token
      setAccessToken(null);
      setAccessTokenState(null);
      setUser(null);
      // Keep the indicator cookie on temporary failures (backend / Redis unavailable)
      if (isSessionGone(error)) {
        setAuthSessionCookie(false);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    checkAuth();

    const handleSessionExpired = () => {
      setAccessToken(null);
      setAccessTokenState(null);
      setUser(null);
      setAuthSessionCookie(false);
    };

    window.addEventListener('auth:session_expired', handleSessionExpired);
    return () => {
      window.removeEventListener('auth:session_expired', handleSessionExpired);
    };
  }, [checkAuth]);

  // Sign In action
  const signin = async (email, password) => {
    const { data } = await api.post('/api/auth/signin', { email, password });
    if (data.success) {
      setAccessToken(data.accessToken);
      setAccessTokenState(data.accessToken);
      setUser(data.user);
      setAuthSessionCookie(true);
    }
    return data;
  };

  // Sign Up action
  const signup = async (full_name, email, password) => {
    const { data } = await api.post('/api/auth/signup', {
      full_name,
      email,
      password,
    });
    return data;
  };

  // Sign Out action
  const signout = async () => {
    try {
      await api.post('/api/auth/signout');
    } catch (err) {
      console.warn('[Signout Error]:', err.message);
    } finally {
      setAccessToken(null);
      setAccessTokenState(null);
      setUser(null);
      setAuthSessionCookie(false);
      if (typeof window !== 'undefined') {
        window.location.href = '/signin';
      }
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        accessToken: accessTokenState,
        loading,
        signin,
        signup,
        signout,
        checkAuth,
        isAuthenticated: !!user,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export default AuthContext;
