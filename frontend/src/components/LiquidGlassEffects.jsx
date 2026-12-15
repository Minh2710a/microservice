'use client';

import { useEffect } from 'react';

const GLASS_SELECTOR = [
  '.panel',
  '.destination',
  '.hero',
  '.button',
  '.header-button',
  '[class*="card"]',
  '[class*="section"]',
  '[class*="demoBox"]',
  '[class*="orderCard"]',
  '[class*="simStat"]',
  '[class*="btn"]',
  '[class*="dropdown"]',
  '[class*="toast"]',
  '[class*="bellBtn"]',
].join(',');

/**
 * Interactive Liquid Glass layer:
 * - Tracks pointer coordinates on glass surfaces to drive a dynamic specular
 *   light reflection (`--lg-x`, `--lg-y`, `--lg-active`).
 * - Updates subtle ambient liquid background refraction (`--bg-x`, `--bg-y`).
 * - Zero React re-renders: mutates CSS custom properties directly inside rAF.
 */
export default function LiquidGlassEffects() {
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return undefined;

    let activeEl = null;
    let rafId = 0;
    let lastEvent = null;

    const clearActive = () => {
      if (activeEl) {
        activeEl.style.setProperty('--lg-active', '0');
        activeEl = null;
      }
    };

    const update = () => {
      rafId = 0;
      const e = lastEvent;
      if (!e) return;

      // Subtle ambient light drift following cursor across the viewport
      const vx = (e.clientX / window.innerWidth) * 100;
      const vy = (e.clientY / window.innerHeight) * 100;
      document.documentElement.style.setProperty('--bg-x', `${vx.toFixed(1)}%`);
      document.documentElement.style.setProperty('--bg-y', `${vy.toFixed(1)}%`);

      const target = e.target instanceof Element ? e.target.closest(GLASS_SELECTOR) : null;

      if (activeEl && activeEl !== target) {
        activeEl.style.setProperty('--lg-active', '0');
      }

      if (target instanceof HTMLElement) {
        const rect = target.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        target.style.setProperty('--lg-x', `${x.toFixed(1)}px`);
        target.style.setProperty('--lg-y', `${y.toFixed(1)}px`);
        target.style.setProperty('--lg-active', '1');
        activeEl = target;
      } else {
        activeEl = null;
      }
    };

    const onPointerMove = (e) => {
      lastEvent = e;
      if (!rafId) rafId = window.requestAnimationFrame(update);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerleave', clearActive, { passive: true });
    window.addEventListener('blur', clearActive);

    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerleave', clearActive);
      window.removeEventListener('blur', clearActive);
      if (rafId) window.cancelAnimationFrame(rafId);
      clearActive();
    };
  }, []);

  return (
    <div className="liquid-ambient" aria-hidden="true">
      <div className="liquid-orb liquid-orb-1" />
      <div className="liquid-orb liquid-orb-2" />
      <div className="liquid-orb liquid-orb-3" />
    </div>
  );
}
