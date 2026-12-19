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
  ApiError,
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

function isPermanentMergeError(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.status === 400 || error.status === 404)
  );
}

function isUnauthorizedError(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}

function getSavedGuestCart(): CartItem[] {
  try {
    const savedCart = localStorage.getItem(GUEST_CART_KEY);
    if (!savedCart) return [];
    const parsed = JSON.parse(savedCart);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CartItem =>
        item !== null &&
        typeof item === 'object' &&
        Number.isInteger((item as CartItem).id) &&
        (item as CartItem).id > 0 &&
        Number.isInteger((item as CartItem).quantity) &&
        (item as CartItem).quantity > 0
    );
  } catch {
    return [];
  }
}

function saveGuestCart(items: CartItem[]): void {
  if (items.length === 0) {
    localStorage.removeItem(GUEST_CART_KEY);
    return;
  }
  localStorage.setItem(GUEST_CART_KEY, JSON.stringify(items));
}

export function CartProvider({ children }: { children: ReactNode }) {
  const { token } = useAuth();

  const [cartItems, setCartItems] = useState<CartItem[]>(getSavedGuestCart);
  const [feedback, setFeedback] = useState<CartFeedback | null>(null);

  const syncingToken = useRef<string | null>(null);
  const activeSyncPromise = useRef<{ token: string; promise: Promise<void> } | null>(null);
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

  // Restore the user's database cart and merge any guest items safely.
  useEffect(() => {
    const hadPreviousToken = previousToken.current !== null;
    previousToken.current = token;

    if (!token) {
      syncingToken.current = null;
      activeSyncPromise.current = null;
      // Only reset React cart state when transitioning from authenticated -> logged out.
      // Preserve any retained unmerged guest items saved in localStorage.
      if (hadPreviousToken) {
        const retainedGuestItems = getSavedGuestCart();
        queueMicrotask(() => {
          setCartItems(retainedGuestItems);
        });
      }
      return;
    }

    let cancelled = false;

    const runMergeIfNeeded = async () => {
      if (activeSyncPromise.current?.token === token) {
        await activeSyncPromise.current.promise;
        return;
      }
      if (syncingToken.current === token) {
        return;
      }

      syncingToken.current = token;
      const mergePromise = (async () => {
        const guestItems = getSavedGuestCart();
        if (guestItems.length === 0) return;

        const retryableItems: CartItem[] = [];
        const removedNames: string[] = [];

        for (let index = 0; index < guestItems.length; index += 1) {
          if (previousToken.current !== token) {
            // User logged out mid-sync; retain this and remaining items.
            retryableItems.push(...guestItems.slice(index));
            saveGuestCart(retryableItems);
            return;
          }

          const item = guestItems[index];
          try {
            await addCartItem(token, item.id, item.quantity);
          } catch (itemError) {
            if (isUnauthorizedError(itemError) || previousToken.current !== token) {
              retryableItems.push(...guestItems.slice(index));
              saveGuestCart(retryableItems);
              return;
            }
            if (isPermanentMergeError(itemError)) {
              removedNames.push(item.name || `Item #${item.id}`);
            } else {
              retryableItems.push(item);
              console.error('Guest cart item merge failed (will retry):', itemError);
            }
          }
        }

        saveGuestCart(retryableItems);

        if (retryableItems.length > 0 && removedNames.length > 0) {
          showFeedback(
            'error',
            `Some items could not be added (${removedNames.join(', ')}). ${retryableItems.length} item${retryableItems.length === 1 ? '' : 's'} kept for retry.`
          );
        } else if (retryableItems.length > 0) {
          showFeedback(
            'error',
            `${retryableItems.length} guest cart item${retryableItems.length === 1 ? '' : 's'} could not be synced yet and ${retryableItems.length === 1 ? 'was' : 'were'} saved to retry.`
          );
        } else if (removedNames.length > 0) {
          showFeedback(
            'error',
            `Unavailable item${removedNames.length === 1 ? '' : 's'} skipped during cart sync: ${removedNames.join(', ')}.`
          );
        }
      })();

      activeSyncPromise.current = { token, promise: mergePromise };
      try {
        await mergePromise;
      } finally {
        if (activeSyncPromise.current?.promise === mergePromise) {
          activeSyncPromise.current = null;
        }
      }
    };

    const synchronizeCart = async () => {
      try {
        await runMergeIfNeeded();
        if (cancelled || previousToken.current !== token) return;

        const databaseCart = await getUserCart(token);
        if (cancelled || previousToken.current !== token) return;

        setCartItems(databaseCart);
      } catch (error) {
        if (cancelled || previousToken.current !== token) return;
        console.error('Cart synchronization failed:', error);
        syncingToken.current = null;
        if (!isUnauthorizedError(error)) {
          showFeedback('error', 'Unable to sync your cart right now. Guest items were kept safely.');
        }
      }
    };

    synchronizeCart();

    return () => {
      cancelled = true;
    };
  }, [token, showFeedback]);

  // Save only guest carts locally.
  useEffect(() => {
    if (!token) {
      saveGuestCart(cartItems);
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
