'use client';

import React from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import AmazonLogo from '@/components/AmazonLogo';

export default function OrdersPage() {
  const { user, signout } = useAuth();

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#f0f2f2' }}>
      {/* Amazon Navigation Bar */}
      <header
        style={{
          backgroundColor: '#131921',
          padding: '10px 20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          color: '#ffffff',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
          <AmazonLogo width={90} height={26} />
          <span style={{ fontSize: 13, color: '#cccccc' }}>
            Deliver to {user?.full_name || 'Customer'}
          </span>
        </div>

        <nav style={{ display: 'flex', alignItems: 'center', gap: 20, fontSize: 13 }}>
          <Link href="/" style={{ color: '#ffffff' }}>Home</Link>
          <Link href="/checkout" style={{ color: '#ffffff' }}>Checkout</Link>
          <button
            onClick={signout}
            style={{
              background: '#232f3e',
              border: '1px solid #485769',
              color: '#ffffff',
              padding: '6px 12px',
              borderRadius: 4,
            }}
          >
            Sign Out
          </button>
        </nav>
      </header>

      {/* Main Content */}
      <main style={{ maxWidth: 1000, margin: '24px auto', padding: '0 16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <h1 style={{ fontSize: 26, fontWeight: 500, color: '#0f1111' }}>Your Orders</h1>
          <div style={{ fontSize: 13, color: '#565959' }}>
            Logged in as: <strong>{user?.email}</strong> ({user?.role})
          </div>
        </div>

        {/* Protection confirmation alert */}
        <div
          style={{
            backgroundColor: '#ffffff',
            border: '1px solid #d5d9d9',
            borderRadius: 8,
            padding: 20,
            marginBottom: 20,
            borderLeft: '6px solid #067d62',
          }}
        >
          <h2 style={{ fontSize: 16, color: '#067d62', marginBottom: 6 }}>
            ✓ Protected Route Verified (/orders)
          </h2>
          <p style={{ fontSize: 13, color: '#333333', lineHeight: 1.5 }}>
            This page is strictly protected by <code>src/middleware.js</code>. If an unauthenticated user attempts to access <code>/orders</code> directly, Next.js Middleware automatically redirects them to <code>/signin?redirect=%2Forders</code>.
          </p>
        </div>

        {/* Mock Orders List */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {[
            {
              id: '114-8729104-5832910',
              date: 'October 24, 2026',
              total: '$49.99',
              status: 'Delivered',
              item: 'Echo Dot (5th Gen) | Smart speaker with Alexa',
            },
            {
              id: '112-4019283-9921471',
              date: 'October 20, 2026',
              total: '$129.00',
              status: 'In transit',
              item: 'Kindle Paperwhite (16 GB) – Now with a 6.8" display',
            },
          ].map((order) => (
            <div
              key={order.id}
              style={{
                backgroundColor: '#ffffff',
                border: '1px solid #d5d9d9',
                borderRadius: 8,
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  backgroundColor: '#f0f2f2',
                  padding: '12px 18px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 12,
                  color: '#565959',
                  borderBottom: '1px solid #d5d9d9',
                }}
              >
                <div>
                  <span style={{ textTransform: 'uppercase' }}>ORDER PLACED:</span>{' '}
                  <strong style={{ color: '#0f1111' }}>{order.date}</strong>
                </div>
                <div>
                  <span style={{ textTransform: 'uppercase' }}>TOTAL:</span>{' '}
                  <strong style={{ color: '#0f1111' }}>{order.total}</strong>
                </div>
                <div>
                  <span style={{ textTransform: 'uppercase' }}>ORDER #</span> {order.id}
                </div>
              </div>
              <div style={{ padding: 18 }}>
                <h3 style={{ fontSize: 16, color: '#007185', marginBottom: 4 }}>
                  {order.item}
                </h3>
                <span
                  style={{
                    display: 'inline-block',
                    backgroundColor: order.status === 'Delivered' ? '#e6f4ea' : '#fff3e0',
                    color: order.status === 'Delivered' ? '#137333' : '#b06000',
                    padding: '3px 8px',
                    borderRadius: 4,
                    fontSize: 12,
                    fontWeight: 600,
                  }}
                >
                  {order.status}
                </span>
              </div>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
