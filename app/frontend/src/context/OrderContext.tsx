
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';

import { useAuth } from './AuthContext';

import {
  getUserOrders,
  type ApiOrder,
} from '../services/api';

export type Order = ApiOrder;

interface OrderContextType {
  orders: Order[];
  loading: boolean;
  error: string | null;
  refreshOrders: () => Promise<void>;
}

const OrderContext = createContext<OrderContextType | undefined>(
  undefined
);

export function OrderProvider({ children }: { children: ReactNode }) {
  const { token } = useAuth();

  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Fetch orders belonging to the currently logged-in user.
  const refreshOrders = async () => {
    if (!token) {
      setOrders([]);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const databaseOrders = await getUserOrders(token);
      setOrders(databaseOrders);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to fetch orders.';

      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  // Load orders whenever the authentication token changes.
  useEffect(() => {
    let cancelled = false;

    if (!token) {
      setOrders([]);
      setError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    getUserOrders(token)
      .then((databaseOrders) => {
        if (!cancelled) {
          setOrders(databaseOrders);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to fetch orders.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <OrderContext.Provider
      value={{
        orders,
        loading,
        error,
        refreshOrders,
      }}
    >
      {children}
    </OrderContext.Provider>
  );
}

export function useOrders() {
  const context = useContext(OrderContext);

  if (!context) {
    throw new Error('useOrders must be used inside OrderProvider');
  }

  return context;
}
