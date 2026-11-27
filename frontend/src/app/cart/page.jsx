'use client';

import PriceChangeAlert from '@/components/cart/PriceChangeAlert';
import CartItem from '@/components/cart/CartItem';
import SavedForLater from '@/components/cart/SavedForLater';
import { useCart } from '@/context/CartContext';

// guest cung vao duoc trang nay, dung them /cart vao middleware.js
export default function CartPage() {
  const { items, saved, alerts } = useCart();

  return (
    <main>
      <h1>Shopping Cart</h1>
      {alerts.map((alert) => (
        <PriceChangeAlert key={alert.type + '-' + alert.sku} alert={alert} />
      ))}
      {items.map((item) => (
        <CartItem key={item.sku} item={item} />
      ))}
      <SavedForLater items={saved} />
    </main>
  );
}
