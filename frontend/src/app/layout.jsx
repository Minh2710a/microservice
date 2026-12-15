import './globals.css';
import { AuthProvider } from '@/context/AuthContext';
import { CartProvider } from '@/context/CartContext';
import LiquidGlassEffects from '@/components/LiquidGlassEffects';

export const metadata = {
  title: 'Amazon Clone - Authentication & Services',
  description: 'Amazon Clone built with Next.js App Router and Express Microservices',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <LiquidGlassEffects />
        <AuthProvider>
          <CartProvider>{children}</CartProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
