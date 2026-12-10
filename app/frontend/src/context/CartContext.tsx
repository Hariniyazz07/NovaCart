
import {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  type ReactNode,
} from 'react';

import type { Product } from '../data/products';
import { useAuth } from './AuthContext';

import {
  getUserCart,
  addCartItem,
  updateCartItem,
  removeCartItem,
  clearUserCart,
} from '../services/api';

export interface CartItem extends Product {
  quantity: number;
}

interface CartContextType {
  cartItems: CartItem[];
  cartCount: number;
  cartTotal: number;
  addToCart: (product: Product) => void;
  removeFromCart: (productId: number) => void;
  updateQuantity: (productId: number, quantity: number) => void;
  clearCart: (skipServer?: boolean) => void;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

const GUEST_CART_KEY = 'novacart-cart';

function getSavedGuestCart(): CartItem[] {
  try {
    const savedCart = localStorage.getItem(GUEST_CART_KEY);
    return savedCart ? JSON.parse(savedCart) as CartItem[] : [];
  } catch {
    return [];
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const { token } = useAuth();

  const [cartItems, setCartItems] = useState<CartItem[]>(getSavedGuestCart);

  const syncingToken = useRef<string | null>(null);

  // Restore the user's database cart and merge any guest items.
  useEffect(() => {
    if (!token) {
      syncingToken.current = null;
      setCartItems([]);
      return;
    }

    if (syncingToken.current === token) {
      return;
    }

    syncingToken.current = token;

    const synchronizeCart = async () => {
      try {
        const guestItems = getSavedGuestCart();

        // Merge guest items into the authenticated user's cart.
        for (const item of guestItems) {
          await addCartItem(token, item.id, item.quantity);
        }

        const databaseCart = await getUserCart(token);

        setCartItems(databaseCart);

        localStorage.removeItem(GUEST_CART_KEY);
      } catch (error) {
        console.error('Cart synchronization failed:', error);
        syncingToken.current = null;
      }
    };

    synchronizeCart();
  }, [token]);

  // Save only guest carts locally.
  useEffect(() => {
    if (!token) {
      localStorage.setItem(
        GUEST_CART_KEY,
        JSON.stringify(cartItems)
      );
    }
  }, [cartItems, token]);

  const addToCart = (product: Product) => {
    if (token) {
      addCartItem(token, product.id)
        .then(setCartItems)
        .catch((error) => {
          console.error('Unable to add product:', error);
        });

      return;
    }

    setCartItems((currentItems) => {
      const existingItem = currentItems.find(
        (item) => item.id === product.id
      );

      if (existingItem) {
        return currentItems.map((item) =>
          item.id === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }

      return [...currentItems, { ...product, quantity: 1 }];
    });
  };

  const removeFromCart = (productId: number) => {
    if (token) {
      removeCartItem(token, productId)
        .then(setCartItems)
        .catch((error) => {
          console.error('Unable to remove product:', error);
        });

      return;
    }

    setCartItems((currentItems) =>
      currentItems.filter((item) => item.id !== productId)
    );
  };

  const updateQuantity = (productId: number, quantity: number) => {
    if (quantity < 1) {
      removeFromCart(productId);
      return;
    }

    if (token) {
      updateCartItem(token, productId, quantity)
        .then(setCartItems)
        .catch((error) => {
          console.error('Unable to update quantity:', error);
        });

      return;
    }

    setCartItems((currentItems) =>
      currentItems.map((item) =>
        item.id === productId
          ? { ...item, quantity }
          : item
      )
    );
  };

  const clearCart = (skipServer = false) => {
  if (token && !skipServer) {
    clearUserCart(token)
      .then(() => setCartItems([]))
      .catch((error) => {
        console.error('Unable to clear cart:', error);
      });

    return;
  }

  setCartItems([]);
};

  const cartCount = cartItems.reduce(
    (total, item) => total + item.quantity,
    0
  );

  const cartTotal = cartItems.reduce(
    (total, item) => total + item.price * item.quantity,
    0
  );

  return (
    <CartContext.Provider
      value={{
        cartItems,
        cartCount,
        cartTotal,
        addToCart,
        removeFromCart,
        updateQuantity,
        clearCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const context = useContext(CartContext);

  if (!context) {
    throw new Error('useCart must be used inside CartProvider');
  }

  return context;
}
