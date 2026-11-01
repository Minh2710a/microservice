'use client';

import React, { useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import AmazonLogo from '@/components/AmazonLogo';
import styles from '../auth.module.css';

function SignUpContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectTarget = searchParams.get('redirect') || '/';

  const { signup, signin } = useAuth();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const validate = () => {
    const errors = {};
    if (!fullName.trim()) {
      errors.fullName = 'Enter your name';
    }

    if (!email.trim()) {
      errors.email = 'Enter your email';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      errors.email = 'Enter a valid email address';
    }

    if (!password) {
      errors.password = 'Minimum 6 characters required';
    } else if (password.length < 6) {
      errors.password = 'Passwords must be at least 6 characters.';
    }

    if (password && confirmPassword !== password) {
      errors.confirmPassword = 'Passwords must match';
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
      // 1. Call signup
      await signup(fullName.trim(), email.trim(), password);

      // 2. Automatically sign in immediately after registration
      await signin(email.trim(), password);

      // 3. Redirect user
      router.push(redirectTarget);
    } catch (err) {
      const msg =
        err.response?.data?.message ||
        'An error occurred during registration. Please try again.';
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

      {/* Main Sign Up Card */}
      <div className={styles.card}>
        <h1 className={styles.title}>Create account</h1>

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
          {/* Your name field */}
          <div className={styles.formGroup}>
            <label htmlFor="nameInput" className={styles.label}>
              Your name
            </label>
            <input
              id="nameInput"
              type="text"
              autoComplete="name"
              placeholder="First and last name"
              value={fullName}
              onChange={(e) => {
                setFullName(e.target.value);
                if (fieldErrors.fullName) {
                  setFieldErrors((prev) => ({ ...prev, fullName: null }));
                }
              }}
              className={`${styles.input} ${
                fieldErrors.fullName ? styles.inputError : ''
              }`}
            />
            {fieldErrors.fullName && (
              <div className={styles.fieldError}>
                <span>!</span> {fieldErrors.fullName}
              </div>
            )}
          </div>

          {/* Email field */}
          <div className={styles.formGroup}>
            <label htmlFor="signupEmailInput" className={styles.label}>
              Mobile number or email
            </label>
            <input
              id="signupEmailInput"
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
            <label htmlFor="signupPasswordInput" className={styles.label}>
              Password
            </label>
            <input
              id="signupPasswordInput"
              type="password"
              autoComplete="new-password"
              placeholder="At least 6 characters"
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
            <div className={styles.hint}>
              <span style={{ fontStyle: 'italic', color: '#007185' }}>i</span>{' '}
              Passwords must be at least 6 characters.
            </div>
            {fieldErrors.password && (
              <div className={styles.fieldError}>
                <span>!</span> {fieldErrors.password}
              </div>
            )}
          </div>

          {/* Re-enter password field */}
          <div className={styles.formGroup}>
            <label htmlFor="confirmPasswordInput" className={styles.label}>
              Re-enter password
            </label>
            <input
              id="confirmPasswordInput"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                if (fieldErrors.confirmPassword) {
                  setFieldErrors((prev) => ({
                    ...prev,
                    confirmPassword: null,
                  }));
                }
              }}
              className={`${styles.input} ${
                fieldErrors.confirmPassword ? styles.inputError : ''
              }`}
            />
            {fieldErrors.confirmPassword && (
              <div className={styles.fieldError}>
                <span>!</span> {fieldErrors.confirmPassword}
              </div>
            )}
          </div>

          {/* Primary Action Button */}
          <button
            id="signUpSubmit"
            type="submit"
            className={styles.primaryBtn}
            disabled={submitting}
          >
            {submitting ? (
              <div className={styles.spinner} />
            ) : (
              'Create your Amazon account'
            )}
          </button>
        </form>

        {/* Disclaimer */}
        <p className={styles.disclaimer}>
          By creating an account, you agree to Amazon&apos;s{' '}
          <a href="#conditions">Conditions of Use</a> and{' '}
          <a href="#privacy">Privacy Notice</a>.
        </p>

        {/* Already have an account */}
        <div className={styles.switchPrompt}>
          Already have an account?{' '}
          <Link
            href={`/signin${
              redirectTarget !== '/'
                ? `?redirect=${encodeURIComponent(redirectTarget)}`
                : ''
            }`}
          >
            Sign in &#9656;
          </Link>
        </div>

        {/* Business account info */}
        <div className={styles.businessNotice}>
          <div className={styles.businessTitle}>Buying for work?</div>
          <a href="#business-account">Create a free business account</a>
        </div>
      </div>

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

export default function SignUpPage() {
  return (
    <Suspense
      fallback={
        <div className={styles.container}>
          <div className={styles.spinner} />
        </div>
      }
    >
      <SignUpContent />
    </Suspense>
  );
}
