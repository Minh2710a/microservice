'use client';

import { createContext, useContext, useState } from 'react';

const CartContext = createContext(null);

// TODO:
// - load gio hang bang cartApi, them cac ham add/update/remove/saveForLater
// - user dang nhap xong thi goi mergeGuestCart()
// - luu alerts tu GET /api/cart de trang cart hien thi
export const CartProvider = ({ children }) => {
  const [items, setItems] = useState([]);
  const [saved, setSaved] = useState([]);
  const [alerts, setAlerts] = useState([]);

  return (
    <CartContext.Provider value={{ items, saved, alerts, setItems, setSaved, setAlerts }}>
      {children}
    </CartContext.Provider>
  );
};

export const useCart = () => {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart phai dung trong CartProvider');
  return ctx;
};

export default CartContext;
