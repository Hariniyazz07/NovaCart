import {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  useCallback,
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

export interface CartFeedback {
  type: 'success' | 'error';
  message: string;
}

interface CartContextType {
  cartItems: CartItem[];
  cartCount: number;
  cartTotal: number;
  feedback: CartFeedback | null;
  clearFeedback: () => void;
  addToCart: (product: Product, quantity?: number) => Promise<boolean>;
  removeFromCart: (productId: number) => void;
  updateQuantity: (productId: number, quantity: number) => void;
  clearCart: (skipServer?: boolean) => void;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

const GUEST_CART_KEY = 'novacart-cart';

function getSavedGuestCart(): CartItem[] {
  try {
    const savedCart = localStorage.getItem(GUEST_CART_KEY);
    return savedCart ? (JSON.parse(savedCart) as CartItem[]) : [];
  } catch {
    return [];
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const { token } = useAuth();

  const [cartItems, setCartItems] = useState<CartItem[]>(getSavedGuestCart);
  const [feedback, setFeedback] = useState<CartFeedback | null>(null);

  const syncingToken = useRef<string | null>(null);
  const previousToken = useRef<string | null>(token);
  const feedbackTimer = useRef<number | null>(null);

  const showFeedback = useCallback((type: 'success' | 'error', message: string) => {
    setFeedback({ type, message });
    if (feedbackTimer.current !== null) {
      window.clearTimeout(feedbackTimer.current);
    }
    feedbackTimer.current = window.setTimeout(() => {
      setFeedback(null);
      feedbackTimer.current = null;
    }, 3200);
  }, []);

  const clearFeedback = useCallback(() => {
    if (feedbackTimer.current !== null) {
      window.clearTimeout(feedbackTimer.current);
      feedbackTimer.current = null;
    }
    setFeedback(null);
  }, []);

  useEffect(() => {
    return () => {
      if (feedbackTimer.current !== null) {
        window.clearTimeout(feedbackTimer.current);
      }
    };
  }, []);

  // Restore the user's database cart and merge any guest items.
  useEffect(() => {
    const hadPreviousToken = previousToken.current !== null;
    previousToken.current = token;

    if (!token) {
      syncingToken.current = null;
      // Only clear cart state when transitioning from authenticated -> logged out.
      // Preserve guest cart items loaded from localStorage on initial mount.
      if (hadPreviousToken) {
        setCartItems([]);
      }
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
          try {
            await addCartItem(token, item.id, item.quantity);
          } catch (itemError) {
            console.error('Guest cart item merge failed:', itemError);
          }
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
      localStorage.setItem(GUEST_CART_KEY, JSON.stringify(cartItems));
    }
  }, [cartItems, token]);

  const addToCart = async (product: Product, quantity = 1): Promise<boolean> => {
    const safeQuantity = Number.isInteger(quantity) && quantity > 0 ? quantity : 1;

    if (product.stock <= 0) {
      showFeedback('error', `${product.name} is currently out of stock.`);
      return false;
    }

    if (token) {
      try {
        const updatedCart = await addCartItem(token, product.id, safeQuantity);
        setCartItems(updatedCart);
        showFeedback(
          'success',
          `Added ${safeQuantity > 1 ? `${safeQuantity} × ` : ''}${product.name} to cart.`
        );
        return true;
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Unable to add product to cart.';
        console.error('Unable to add product:', error);
        showFeedback('error', message);
        return false;
      }
    }

    const existingItem = cartItems.find((item) => item.id === product.id);
    const nextQuantity = (existingItem?.quantity ?? 0) + safeQuantity;

    if (nextQuantity > product.stock) {
      showFeedback(
        'error',
        `Only ${product.stock} unit${product.stock === 1 ? '' : 's'} of ${product.name} available.`
      );
      return false;
    }

    setCartItems((currentItems) => {
      const currentExisting = currentItems.find((item) => item.id === product.id);
      if (currentExisting) {
        const updatedQty = Math.min(currentExisting.quantity + safeQuantity, product.stock);
        return currentItems.map((item) =>
          item.id === product.id
            ? { ...item, quantity: updatedQty, stock: product.stock }
            : item
        );
      }

      return [...currentItems, { ...product, quantity: Math.min(safeQuantity, product.stock) }];
    });

    showFeedback(
      'success',
      `Added ${safeQuantity > 1 ? `${safeQuantity} × ` : ''}${product.name} to cart.`
    );
    return true;
  };

  const removeFromCart = (productId: number) => {
    if (token) {
      removeCartItem(token, productId)
        .then((updatedCart) => {
          setCartItems(updatedCart);
          showFeedback('success', 'Item removed from cart.');
        })
        .catch((error) => {
          const message =
            error instanceof Error ? error.message : 'Unable to remove product.';
          console.error('Unable to remove product:', error);
          showFeedback('error', message);
        });

      return;
    }

    setCartItems((currentItems) =>
      currentItems.filter((item) => item.id !== productId)
    );
    showFeedback('success', 'Item removed from cart.');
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
          const message =
            error instanceof Error ? error.message : 'Unable to update quantity.';
          console.error('Unable to update quantity:', error);
          showFeedback('error', message);
        });

      return;
    }

    const existing = cartItems.find((item) => item.id === productId);
    if (existing && typeof existing.stock === 'number' && existing.stock > 0 && quantity > existing.stock) {
      showFeedback(
        'error',
        `Only ${existing.stock} unit${existing.stock === 1 ? '' : 's'} available.`
      );
      return;
    }

    setCartItems((currentItems) =>
      currentItems.map((item) =>
        item.id === productId ? { ...item, quantity } : item
      )
    );
  };

  const clearCart = (skipServer = false) => {
    if (token && !skipServer) {
      clearUserCart(token)
        .then(() => setCartItems([]))
        .catch((error) => {
          console.error('Unable to clear cart:', error);
          showFeedback('error', 'Unable to clear cart.');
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
        feedback,
        clearFeedback,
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

// eslint-disable-next-line react-refresh/only-export-components
export function useCart() {
  const context = useContext(CartContext);

  if (!context) {
    throw new Error('useCart must be used inside CartProvider');
  }

  return context;
}
