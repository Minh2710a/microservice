'use client';

import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import * as cartApi from '@/lib/cartApi';
import { useAuth } from '@/context/AuthContext';
import { getErrorMessage } from '@/lib/format';

const CartContext = createContext(null);

// Gio hang luu o cart-service (Redis + gRPC inventory-service).
// Moi API tra ve { items, saved, alerts } nen chi can cap nhat state 1 cho.
export const CartProvider = ({ children }) => {
  const { user, loading: authLoading } = useAuth();
  const [items, setItems] = useState([]);
  const [saved, setSaved] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Nho user lan truoc de biet luc nao vua dang nhap -> tu dong merge gio guest
  const prevUserId = useRef(null);

  const applyCart = (data) => {
    setItems(data.items || []);
    setSaved(data.saved || []);
    setAlerts(data.alerts || []);
    setError('');
  };

  const run = async (apiCall) => {
    try {
      const data = await apiCall();
      applyCart(data);
      return true;
    } catch (err) {
      setError(getErrorMessage(err));
      return false;
    }
  };

  // Cho auth check xong moi load gio (de co token).
  // Vua dang nhap thi tu dong gop gio guest (cart:guest:<id>) vao gio user (cart:user:<id>).
  useEffect(() => {
    if (authLoading) return;

    const userId = user ? user.id : null;
    const justSignedIn = userId && prevUserId.current !== userId;
    prevUserId.current = userId;

    setLoading(true);
    const call = justSignedIn ? cartApi.mergeGuestCart : cartApi.getCart;
    run(call).finally(() => setLoading(false));
  }, [user, authLoading]);

  const refresh = () => run(cartApi.getCart);

  // Ho tro ca object tu inventory-service (sku_id, spu_id, product_title, unit_price, thumbnail_url)
  // lan object tu search-service (sku, productId, spuId, name, price, thumbnailUrl)
  const addItem = (product, qty = 1) => {
    const sku = product.sku || product.sku_id;
    const spuId = product.spuId || product.spu_id || product.productId || sku;
    const productId = product.productId || spuId;
    const name = product.name || product.product_title;
    const price = Number(product.price ?? product.unit_price ?? 0);
    const thumbnailUrl = product.thumbnailUrl || product.thumbnail_url || '';

    return run(() =>
      cartApi.addItem({
        productId,
        spuId,
        sku,
        qty,
        name,
        price,
        thumbnailUrl,
      })
    );
  };

  const updateItemQty = (sku, qty) => {
    if (qty < 1) return run(() => cartApi.removeItem(sku));
    return run(() => cartApi.updateItemQty(sku, qty));
  };

  const removeItem = (sku) => run(() => cartApi.removeItem(sku));
  const clearCart = () => run(cartApi.clearCart);
  const saveForLater = (sku) => run(() => cartApi.saveForLater(sku));
  const moveToCart = (sku) => run(() => cartApi.moveToCart(sku));
  const removeSavedItem = (sku) => run(() => cartApi.removeSavedItem(sku));
  const acceptPriceChanges = () => run(cartApi.acceptPriceChanges);

  const totalCount = useMemo(
    () => items.reduce((sum, item) => sum + (Number(item.qty) || 0), 0),
    [items]
  );

  const qtyBySku = useMemo(() => {
    const map = {};
    for (const item of items) map[item.sku] = item.qty;
    return map;
  }, [items]);

  return (
    <CartContext.Provider
      value={{
        items,
        saved,
        alerts,
        loading,
        error,
        totalCount,
        qtyBySku,
        refresh,
        addItem,
        updateItemQty,
        removeItem,
        clearCart,
        saveForLater,
        moveToCart,
        removeSavedItem,
        acceptPriceChanges,
      }}
    >
      {children}
    </CartContext.Provider>
  );
};

export const useCart = () => {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart phai dung trong CartProvider');
  return ctx;
};
