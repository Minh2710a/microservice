'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import api from '@/lib/axios';
import AmazonLogo from '@/components/AmazonLogo';

export default function HomePage() {
  const { user, accessToken, loading, signout, checkAuth } = useAuth();
  const [apiResponse, setApiResponse] = useState(null);
  const [testingApi, setTestingApi] = useState(false);

  // Test calling GET /api/auth/me using Axios instance with Bearer accessToken
  const handleTestGetMe = async () => {
    setTestingApi(true);
    setApiResponse(null);
    try {
      const res = await api.get('/api/auth/me');
      setApiResponse({
        endpoint: 'GET /api/auth/me',
        status: res.status,
        data: res.data,
      });
    } catch (err) {
      setApiResponse({
        endpoint: 'GET /api/auth/me',
        status: err.response?.status || 500,
        error: err.response?.data || err.message,
      });
    } finally {
      setTestingApi(false);
    }
  };

  // Test calling POST /api/auth/refresh manually
  const handleTestRefresh = async () => {
    setTestingApi(true);
    setApiResponse(null);
    try {
      const res = await api.post('/api/auth/refresh');
      setApiResponse({
        endpoint: 'POST /api/auth/refresh',
        status: res.status,
        data: res.data,
      });
      // Refresh AuthContext state
      await checkAuth();
    } catch (err) {
      setApiResponse({
        endpoint: 'POST /api/auth/refresh',
        status: err.response?.status || 500,
        error: err.response?.data || err.message,
      });
    } finally {
      setTestingApi(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', backgroundColor: '#eaeded' }}>
      {/* Top Amazon Header */}
      <header
        style={{
          backgroundColor: '#131921',
          color: '#ffffff',
          padding: '10px 18px',
          display: 'flex',
          alignItems: 'center',
          gap: 18,
          flexWrap: 'wrap',
        }}
      >
        <AmazonLogo width={96} height={28} />
        <Link href="/products" style={{ color: "#fff", fontWeight: 600 }}>Sản phẩm</Link>

        <div style={{ fontSize: 12, color: '#cccccc', display: 'flex', flexDirection: 'column' }}>
          <span>Deliver to</span>
          <strong style={{ color: '#ffffff' }}>
            {user ? user.full_name.split(' ')[0] : 'Vietnam'}
          </strong>
        </div>

        {/* Search bar mockup */}
        <div style={{ flex: 1, minWidth: 260, display: 'flex', height: 40 }}>
          <input
            type="text"
            placeholder="Search Amazon Clone"
            style={{
              flex: 1,
              padding: '0 12px',
              border: 'none',
              borderRadius: '4px 0 0 4px',
              fontSize: 14,
              outline: 'none',
            }}
          />
          <button
            style={{
              backgroundColor: '#febd69',
              border: 'none',
              borderRadius: '0 4px 4px 0',
              padding: '0 16px',
              cursor: 'pointer',
              fontWeight: 'bold',
            }}
          >
            🔍
          </button>
        </div>

        {/* Right Nav */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
          {user ? (
            <div style={{ fontSize: 12, lineHeight: 1.2 }}>
              <span style={{ color: '#cccccc' }}>Hello, {user.full_name}</span>
              <div style={{ fontWeight: 700, color: '#ffffff', cursor: 'pointer' }}>
                Account &amp; Lists ▾
              </div>
            </div>
          ) : (
            <Link
              href="/signin"
              style={{
                fontSize: 12,
                lineHeight: 1.2,
                color: '#ffffff',
                textDecoration: 'none',
              }}
            >
              <span style={{ color: '#cccccc' }}>Hello, sign in</span>
              <div style={{ fontWeight: 700 }}>Account &amp; Lists ▾</div>
            </Link>
          )}

          <Link
            href="/orders"
            style={{
              fontSize: 12,
              lineHeight: 1.2,
              color: '#ffffff',
              textDecoration: 'none',
            }}
          >
            <span style={{ color: '#cccccc' }}>Returns</span>
            <div style={{ fontWeight: 700 }}>&amp; Orders</div>
          </Link>

          <Link
            href="/checkout"
            style={{
              fontSize: 14,
              fontWeight: 700,
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              textDecoration: 'none',
            }}
          >
            🛒 Cart
          </Link>

          {user && (
            <button
              onClick={signout}
              style={{
                backgroundColor: '#232f3e',
                border: '1px solid #485769',
                color: '#ffffff',
                borderRadius: 4,
                padding: '6px 12px',
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              Sign Out
            </button>
          )}
        </div>
      </header>

      {/* Sub Header */}
      <div
        style={{
          backgroundColor: '#232f3e',
          color: '#ffffff',
          padding: '8px 18px',
          fontSize: 13,
          display: 'flex',
          gap: 18,
        }}
      >
        <span>☰ All</span>
        <span>Today&apos;s Deals</span>
        <span>Customer Service</span>
        <span>Registry</span>
        <span>Gift Cards</span>
        <span>Sell</span>
      </div>

      {/* Main Content Area */}
      <main style={{ maxWidth: 1100, margin: '24px auto', padding: '0 16px', width: '100%' }}>
        {/* Banner */}
        <div
          style={{
            backgroundColor: '#ffffff',
            borderRadius: 8,
            padding: 24,
            marginBottom: 20,
            border: '1px solid #d5d9d9',
            boxShadow: '0 2px 5px rgba(213,217,217,.5)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <h1 style={{ fontSize: 24, fontWeight: 700, color: '#0f1111', marginBottom: 6 }}>
                Amazon Clone - Microservices Authentication (Week 1)
              </h1>
              <p style={{ color: '#565959', fontSize: 14 }}>
                Architecture: Next.js (App Router, Port 3000) • Express.js auth-service (Port 4001) • NeonDB (PostgreSQL) • Upstash Redis
              </p>
            </div>

            {loading ? (
              <span style={{ fontSize: 13, color: '#767676' }}>Checking session...</span>
            ) : user ? (
              <span
                style={{
                  backgroundColor: '#e6f4ea',
                  color: '#137333',
                  padding: '6px 14px',
                  borderRadius: 16,
                  fontWeight: 600,
                  fontSize: 13,
                }}
              >
                ● Authenticated as {user.role}
              </span>
            ) : (
              <div style={{ display: 'flex', gap: 10 }}>
                <Link
                  href="/signin"
                  style={{
                    backgroundColor: '#ffd814',
                    borderColor: '#fcd200',
                    borderWidth: 1,
                    borderStyle: 'solid',
                    borderRadius: 8,
                    padding: '8px 18px',
                    color: '#0f1111',
                    fontWeight: 600,
                    textDecoration: 'none',
                    fontSize: 13,
                  }}
                >
                  Sign in
                </Link>
                <Link
                  href="/signup"
                  style={{
                    backgroundColor: '#ffffff',
                    border: '1px solid #d5d9d9',
                    borderRadius: 8,
                    padding: '8px 18px',
                    color: '#0f1111',
                    fontWeight: 600,
                    textDecoration: 'none',
                    fontSize: 13,
                  }}
                >
                  Sign up
                </Link>
              </div>
            )}
          </div>
        </div>

        {/* User Session & API Testing Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20 }}>
          {/* User Info Card */}
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: 8,
              padding: 20,
              border: '1px solid #d5d9d9',
            }}
          >
            <h2 style={{ fontSize: 17, fontWeight: 700, marginBottom: 14, color: '#0f1111' }}>
              👤 Current User State
            </h2>

            {user ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13 }}>
                <div><strong>Full Name:</strong> {user.full_name}</div>
                <div><strong>Email:</strong> {user.email}</div>
                <div><strong>User ID (UUID):</strong> <code style={{ fontSize: 12, background: '#f5f5f5', padding: '2px 4px' }}>{user.id}</code></div>
                <div><strong>Role:</strong> <span style={{ textTransform: 'capitalize' }}>{user.role}</span></div>
                {user.created_at && (
                  <div><strong>Member since:</strong> {new Date(user.created_at).toLocaleDateString()}</div>
                )}
                <div style={{ marginTop: 8 }}>
                  <strong>In-Memory Access Token:</strong>
                  <div
                    style={{
                      wordBreak: 'break-all',
                      background: '#f8f9fa',
                      border: '1px solid #e7e7e7',
                      borderRadius: 4,
                      padding: 8,
                      fontSize: 11,
                      marginTop: 4,
                      maxHeight: 70,
                      overflowY: 'auto',
                    }}
                  >
                    {accessToken || '(Stored in-memory by Axios)'}
                  </div>
                </div>
              </div>
            ) : (
              <div style={{ color: '#565959', fontSize: 13, lineHeight: 1.6 }}>
                You are currently browsing as a guest. Please sign in or create an account to authenticate with NeonDB and generate your Upstash Redis session!
              </div>
            )}
          </div>

          {/* Middleware Testing Card */}
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: 8,
              padding: 20,
              border: '1px solid #d5d9d9',
            }}
          >
            <h2 style={{ fontSize: 17, fontWeight: 700, marginBottom: 14, color: '#0f1111' }}>
              🛡️ Route Protection (Next.js Middleware)
            </h2>
            <p style={{ fontSize: 13, color: '#565959', marginBottom: 14, lineHeight: 1.5 }}>
              Try accessing the protected routes below. If not logged in, <code>src/middleware.js</code> will automatically redirect you to <code>/signin?redirect=...</code>.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <Link
                href="/orders"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '10px 14px',
                  backgroundColor: '#f8f9fa',
                  border: '1px solid #d5d9d9',
                  borderRadius: 6,
                  color: '#0f1111',
                  textDecoration: 'none',
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                <span>📦 /orders</span>
                <span style={{ fontSize: 12, color: '#007185' }}>Test Route &rarr;</span>
              </Link>

              <Link
                href="/checkout"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '10px 14px',
                  backgroundColor: '#f8f9fa',
                  border: '1px solid #d5d9d9',
                  borderRadius: 6,
                  color: '#0f1111',
                  textDecoration: 'none',
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                <span>💳 /checkout</span>
                <span style={{ fontSize: 12, color: '#007185' }}>Test Route &rarr;</span>
              </Link>
            </div>
          </div>

          {/* Axios Interceptor & Refresh Token Verification */}
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: 8,
              padding: 20,
              border: '1px solid #d5d9d9',
            }}
          >
            <h2 style={{ fontSize: 17, fontWeight: 700, marginBottom: 14, color: '#0f1111' }}>
              ⚡ API &amp; Interceptor Actions
            </h2>
            <p style={{ fontSize: 13, color: '#565959', marginBottom: 14, lineHeight: 1.5 }}>
              Interact directly with the Express <code>auth-service</code> (port 4001):
            </p>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button
                onClick={handleTestGetMe}
                disabled={testingApi || !user}
                style={{
                  backgroundColor: '#ffd814',
                  borderColor: '#fcd200',
                  borderWidth: 1,
                  borderStyle: 'solid',
                  borderRadius: 6,
                  padding: '8px 14px',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: user ? 'pointer' : 'not-allowed',
                  opacity: user ? 1 : 0.6,
                }}
              >
                Test GET /api/auth/me
              </button>

              <button
                onClick={handleTestRefresh}
                disabled={testingApi}
                style={{
                  backgroundColor: '#ffffff',
                  border: '1px solid #d5d9d9',
                  borderRadius: 6,
                  padding: '8px 14px',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Test POST /api/auth/refresh
              </button>
            </div>

            {/* Response Console */}
            {apiResponse && (
              <div style={{ marginTop: 14 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#565959', marginBottom: 4 }}>
                  API Response ({apiResponse.endpoint} - Status {apiResponse.status}):
                </div>
                <pre
                  style={{
                    backgroundColor: '#1e1e1e',
                    color: '#4ec9b0',
                    padding: 10,
                    borderRadius: 6,
                    fontSize: 11,
                    overflowX: 'auto',
                    maxHeight: 140,
                  }}
                >
                  {JSON.stringify(apiResponse.data || apiResponse.error, null, 2)}
                </pre>
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer
        style={{
          marginTop: 'auto',
          backgroundColor: '#131921',
          color: '#ffffff',
          textAlign: 'center',
          padding: '24px 16px',
          fontSize: 12,
        }}
      >
        <div style={{ marginBottom: 12 }}>
          <AmazonLogo width={80} height={24} />
        </div>
        <p style={{ color: '#999999' }}>
          Amazon Clone Microservices • Week 1 Authentication Implementation
        </p>
      </footer>
    </div>
  );
}
