'use client';

import React from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import AmazonLogo from '@/components/AmazonLogo';

export default function CheckoutPage() {
  const { user, signout } = useAuth();

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#ffffff' }}>
      {/* Checkout Minimal Amazon Header */}
      <header
        style={{
          borderBottom: '1px solid #d5d9d9',
          padding: '14px 24px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          backgroundColor: '#fafafa',
        }}
      >
        <AmazonLogo width={100} height={28} />
        <h1 style={{ fontSize: 22, fontWeight: 400, color: '#333333' }}>
          Checkout ({user ? '1 item' : 'Guest'})
        </h1>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Link href="/" style={{ fontSize: 13, color: '#007185' }}>
            Back to store
          </Link>
          <button
            onClick={signout}
            style={{
              background: '#f0f2f2',
              border: '1px solid #d5d9d9',
              padding: '4px 10px',
              borderRadius: 4,
              fontSize: 12,
            }}
          >
            Sign Out
          </button>
        </div>
      </header>

      {/* Main Checkout Area */}
      <main style={{ maxWidth: 900, margin: '32px auto', padding: '0 16px' }}>
        <div
          style={{
            backgroundColor: '#f6ffed',
            border: '1px solid #b7eb8f',
            borderRadius: 8,
            padding: 16,
            marginBottom: 24,
            display: 'flex',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <span style={{ fontSize: 20 }}>🔒</span>
          <div>
            <strong style={{ color: '#389e0d' }}>
              Secure Checkout (/checkout) Protected Route
            </strong>
            <p style={{ fontSize: 13, color: '#555555', marginTop: 2 }}>
              Authenticated user: <strong>{user?.full_name}</strong> ({user?.email}).
              Protected by Next.js <code>src/middleware.js</code>.
            </p>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 24 }}>
          {/* Shipping address & payment summary */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ border: '1px solid #d5d9d9', borderRadius: 8, padding: 18 }}>
              <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 8 }}>
                1. Shipping Address
              </h2>
              <p style={{ fontSize: 13, color: '#333333', lineHeight: 1.6 }}>
                <strong>{user?.full_name}</strong><br />
                123 Amazon Way, Suite 400<br />
                Seattle, WA 98109<br />
                United States
              </p>
            </div>

            <div style={{ border: '1px solid #d5d9d9', borderRadius: 8, padding: 18 }}>
              <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 8 }}>
                2. Payment Method
              </h2>
              <p style={{ fontSize: 13, color: '#333333', lineHeight: 1.6 }}>
                Amazon Prime Rewards Visa Signature Card ending in 4242
              </p>
            </div>
          </div>

          {/* Order Summary box */}
          <div
            style={{
              border: '1px solid #d5d9d9',
              borderRadius: 8,
              padding: 18,
              backgroundColor: '#fafafa',
              height: 'fit-content',
            }}
          >
            <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 14 }}>
              Order Summary
            </h2>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 8 }}>
              <span>Items:</span>
              <span>$39.99</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 8 }}>
              <span>Shipping & handling:</span>
              <span style={{ color: '#067d62' }}>$0.00 (FREE)</span>
            </div>
            <hr style={{ border: 'none', borderTop: '1px solid #d5d9d9', margin: '12px 0' }} />
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 16,
                fontWeight: 700,
                color: '#b12704',
                marginBottom: 16,
              }}
            >
              <span>Order Total:</span>
              <span>$39.99</span>
            </div>
            <button
              onClick={() => alert('Order placement mockup completed for Week 1 testing!')}
              style={{
                width: '100%',
                backgroundColor: '#ffd814',
                borderColor: '#fcd200',
                borderWidth: 1,
                borderStyle: 'solid',
                borderRadius: 8,
                padding: '9px 0',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Place your order
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
