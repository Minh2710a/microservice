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
  const requestedRedirect = searchParams.get('redirect');
  const redirectTarget = ['/', '/orders', '/checkout', '/account', '/seller'].includes(requestedRedirect) ? requestedRedirect : '/';

  const { signin } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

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
        <p className={styles.eyebrow}>YOUR ACCOUNT</p><h1 className={styles.title}>Welcome back</h1><p className={styles.subtitle}>Sign in to continue to Amazon Clone.</p>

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
              Email address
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
            {submitting ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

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
<Link href="/">← Back to home</Link>
        <p className={styles.copyright}>
          Amazon Clone · Authentication preview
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
