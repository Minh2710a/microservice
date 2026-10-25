'use client';

import React, { useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import AmazonLogo from '@/components/AmazonLogo';
import styles from '../auth.module.css';

function SignInContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectTarget = searchParams.get('redirect') || '/';

  const { signin } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [showHelp, setShowHelp] = useState(false);

  const validate = () => {
    const errors = {};
    if (!email.trim()) {
      errors.email = 'Enter your email';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      errors.email = 'Enter a valid email address';
    }

    if (!password) {
      errors.password = 'Enter your password';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!validate()) return;

    setSubmitting(true);
    try {
      await signin(email.trim(), password);
      router.push(redirectTarget);
    } catch (err) {
      const msg =
        err.response?.data?.message ||
        'We cannot find an account with that email address or the password was incorrect.';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={styles.container}>
      {/* Header with Amazon Logo */}
      <div className={styles.logoWrapper}>
        <AmazonLogo width={103} height={31} />
      </div>

      {/* Main Sign In Card */}
      <div className={styles.card}>
        <h1 className={styles.title}>Sign in</h1>

        {/* Amazon Error Alert Box */}
        {error && (
          <div className={styles.alert} role="alert">
            <svg
              className={styles.alertIcon}
              viewBox="0 0 24 24"
              fill="currentColor"
            >
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z" />
            </svg>
            <div>
              <div className={styles.alertHeading}>There was a problem</div>
              <div className={styles.alertMessage}>{error}</div>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate>
          {/* Email field */}
          <div className={styles.formGroup}>
            <label htmlFor="emailInput" className={styles.label}>
              Email or mobile phone number
            </label>
            <input
              id="emailInput"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (fieldErrors.email) {
                  setFieldErrors((prev) => ({ ...prev, email: null }));
                }
              }}
              className={`${styles.input} ${
                fieldErrors.email ? styles.inputError : ''
              }`}
            />
            {fieldErrors.email && (
              <div className={styles.fieldError}>
                <span>!</span> {fieldErrors.email}
              </div>
            )}
          </div>

          {/* Password field */}
          <div className={styles.formGroup}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'baseline',
              }}
            >
              <label htmlFor="passwordInput" className={styles.label}>
                Password
              </label>
              <a
                href="#forgot-password"
                onClick={(e) => {
                  e.preventDefault();
                  alert('Password reset link is not required for Week 1 authentication flow.');
                }}
                style={{ fontSize: 12 }}
              >
                Forgot your password?
              </a>
            </div>
            <input
              id="passwordInput"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (fieldErrors.password) {
                  setFieldErrors((prev) => ({ ...prev, password: null }));
                }
              }}
              className={`${styles.input} ${
                fieldErrors.password ? styles.inputError : ''
              }`}
            />
            {fieldErrors.password && (
              <div className={styles.fieldError}>
                <span>!</span> {fieldErrors.password}
              </div>
            )}
          </div>

          {/* Primary Action Button */}
          <button
            id="signInSubmit"
            type="submit"
            className={styles.primaryBtn}
            disabled={submitting}
          >
            {submitting ? <div className={styles.spinner} /> : 'Sign in'}
          </button>
        </form>

        {/* Disclaimer */}
        <p className={styles.disclaimer}>
          By continuing, you agree to Amazon&apos;s{' '}
          <a href="#conditions">Conditions of Use</a> and{' '}
          <a href="#privacy">Privacy Notice</a>.
        </p>

        {/* Need Help Accordion */}
        <button
          type="button"
          className={styles.helpToggle}
          onClick={() => setShowHelp(!showHelp)}
        >
          <span>{showHelp ? '▾' : '▸'}</span> Need help?
        </button>

        {showHelp && (
          <div className={styles.helpContent}>
            <p>
              <a href="#forgot-password">Forgot your password?</a>
            </p>
            <p style={{ marginTop: 6 }}>
              <a href="#other-issues">Other issues with Sign-In</a>
            </p>
          </div>
        )}

        {/* Business account info */}
        <div className={styles.businessNotice}>
          <div className={styles.businessTitle}>Buying for work?</div>
          <a href="#business-account">Shop on Amazon Business</a>
        </div>
      </div>

      {/* New to Amazon Divider */}
      <div className={styles.dividerSection}>
        <div className={styles.dividerLine} />
        <span className={styles.dividerText}>New to Amazon?</span>
      </div>

      {/* Create your Amazon account Secondary Button */}
      <Link
        id="createAccountSubmit"
        href={`/signup${
          redirectTarget !== '/'
            ? `?redirect=${encodeURIComponent(redirectTarget)}`
            : ''
        }`}
        className={styles.secondaryBtn}
      >
        Create your Amazon account
      </Link>

      {/* Footer */}
      <footer className={styles.footer}>
        <div className={styles.footerDivider} />
        <div className={styles.footerLinks}>
          <a href="#conditions">Conditions of Use</a>
          <a href="#privacy">Privacy Notice</a>
          <a href="#help">Help</a>
        </div>
        <p className={styles.copyright}>
          © 1996–2026, Amazon.com, Inc. or its affiliates
        </p>
      </footer>
    </div>
  );
}

export default function SignInPage() {
  return (
    <Suspense
      fallback={
        <div className={styles.container}>
          <div className={styles.spinner} />
        </div>
      }
    >
      <SignInContent />
    </Suspense>
  );
}
