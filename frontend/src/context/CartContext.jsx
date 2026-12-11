'use client';

import { createContext, useContext, useEffect, useRef, useState } from 'react';
import * as cartApi from '@/lib/cartApi';
import { useAuth } from '@/context/AuthContext';
import { getErrorMessage } from '@/lib/format';

const CartContext = createContext(null);

// gio hang luu o cart-service (redis), o day chi giu ban copy de hien thi
// api nao cung tra ve { items, saved, alerts } nen chi can set lai la xong
export const CartProvider = ({ children }) => {
  const { user, loading: authLoading } = useAuth();
  const [items, setItems] = useState([]);
  const [saved, setSaved] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // nho user lan truoc de biet luc nao vua dang nhap
  const prevUserId = useRef(null);

  const applyCart = (data) => {
    setItems(data.items || []);
    setSaved(data.saved || []);
    setAlerts(data.alerts || []);
    setError('');
  };

  // goi api roi cap nhat state, loi thi hien message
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

  // cho auth check xong moi load gio (de co token)
  // vua dang nhap thi gop gio guest vao gio user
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

  // gui kem name, price de luc dev chua co catalog-service van test duoc
  // backend production se lay gia tu catalog, khong dung gia nay
  const addItem = (product) =>
    run(() =>
      cartApi.addItem({
        productId: product.productId,
        sku: product.sku,
        qty: 1,
        name: product.name,
        price: product.price,
      })
    );

  const updateItemQty = (sku, qty) => {
    if (qty < 1) return;
    return run(() => cartApi.updateItemQty(sku, qty));
  };

  const removeItem = (sku) => run(() => cartApi.removeItem(sku));
  const saveForLater = (sku) => run(() => cartApi.saveForLater(sku));
  const moveToCart = (sku) => run(() => cartApi.moveToCart(sku));
  const removeSavedItem = (sku) => run(() => cartApi.removeSavedItem(sku));
  const acceptPriceChanges = () => run(cartApi.acceptPriceChanges);

  return (
    <CartContext.Provider
      value={{
        items,
        saved,
        alerts,
        loading,
        error,
        refresh,
        addItem,
        updateItemQty,
        removeItem,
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
