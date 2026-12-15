'use client';

import { useEffect, useState } from 'react';

const CART_EVENT = 'amz-cart-change';
const keyOf = (userId) => `amz_cart_v2:${userId}`;

export function readCart(userId) {
  if (typeof window === 'undefined' || !userId) return {};
  try {
    const raw = window.localStorage.getItem(keyOf(userId));
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function writeCart(userId, cart) {
  if (typeof window === 'undefined' || !userId) return;
  const cleaned = {};
  for (const [skuId, qty] of Object.entries(cart || {})) {
    const n = Number(qty);
    if (Number.isFinite(n) && n > 0) cleaned[skuId] = Math.floor(n);
  }
  window.localStorage.setItem(keyOf(userId), JSON.stringify(cleaned));
  window.dispatchEvent(new CustomEvent(CART_EVENT, { detail: { userId, cart: cleaned } }));
}

export function addToCart(userId, skuId, delta = 1, maxStock = 10) {
  if (!userId || !skuId) return {};
  const current = readCart(userId);
  const cap = Math.max(0, Math.min(10, Number(maxStock) || 10));
  const nextQty = Math.min(Math.max((current[skuId] || 0) + delta, 0), cap);
  const next = { ...current };
  if (nextQty <= 0) delete next[skuId];
  else next[skuId] = nextQty;
  writeCart(userId, next);
  return next;
}

export function clearCart(userId) {
  writeCart(userId, {});
}

export function countCartItems(cart) {
  return Object.values(cart || {}).reduce((sum, q) => sum + (Number(q) > 0 ? Number(q) : 0), 0);
}

/** Reactive hook bound strictly to the signed-in user's cart. New users always start empty {}. */
export function useUserCart(userId) {
  const [cart, setCart] = useState({});

  useEffect(() => {
    if (!userId) {
      setCart({});
      return undefined;
    }
    setCart(readCart(userId));

    const onCustom = (e) => {
      if (e.detail?.userId === userId) setCart(e.detail.cart || {});
    };
    const onStorage = (e) => {
      if (e.key === keyOf(userId)) setCart(readCart(userId));
    };

    window.addEventListener(CART_EVENT, onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(CART_EVENT, onCustom);
      window.removeEventListener('storage', onStorage);
    };
  }, [userId]);

  return {
    cart,
    totalCount: countCartItems(cart),
    addItem: (skuId, delta = 1, maxStock = 10) => addToCart(userId, skuId, delta, maxStock),
    clear: () => clearCart(userId),
  };
}
