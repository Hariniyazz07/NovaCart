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

interface OrderState {
  forToken: string | null;
  orders: Order[];
  error: string | null;
}

export function OrderProvider({ children }: { children: ReactNode }) {
  const { token } = useAuth();

  const [state, setState] = useState<OrderState>({
    forToken: null,
    orders: [],
    error: null,
  });
  const [refreshing, setRefreshing] = useState(false);

  // Fetch orders belonging to the currently logged-in user.
  const refreshOrders = async () => {
    if (!token) {
      setState({ forToken: null, orders: [], error: null });
      return;
    }

    setRefreshing(true);

    try {
      const databaseOrders = await getUserOrders(token);
      setState({ forToken: token, orders: databaseOrders, error: null });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to fetch orders.';

      setState((current) => ({
        forToken: token,
        orders: current.forToken === token ? current.orders : [],
        error: message,
      }));
      throw err;
    } finally {
      setRefreshing(false);
    }
  };

  // Load orders whenever the authentication token changes.
  useEffect(() => {
    if (!token) {
      return;
    }

    let cancelled = false;

    getUserOrders(token)
      .then((databaseOrders) => {
        if (!cancelled) {
          setState({ forToken: token, orders: databaseOrders, error: null });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setState({
            forToken: token,
            orders: [],
            error:
              err instanceof Error
                ? err.message
                : 'Unable to fetch orders.',
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  const orders = token && state.forToken === token ? state.orders : [];
  const error = token && state.forToken === token ? state.error : null;
  const loading = refreshing || (Boolean(token) && state.forToken !== token);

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

// eslint-disable-next-line react-refresh/only-export-components
export function useOrders() {
  const context = useContext(OrderContext);

  if (!context) {
    throw new Error('useOrders must be used inside OrderProvider');
  }

  return context;
}
