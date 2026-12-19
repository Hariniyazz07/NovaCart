import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';

import {
  getCurrentUser,
  loginUser,
  registerUser,
  setUnauthorizedHandler,
  type AuthUser,
} from '../services/api';

interface AuthContextType {
  user: AuthUser | null;
  token: string | null;
  sessionExpired: boolean;
  clearSessionExpired: () => void;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(() => {
    try {
      if (!localStorage.getItem('novacart-token')) {
        localStorage.removeItem('novacart-user');
        return null;
      }

      const savedUser = localStorage.getItem('novacart-user');

      return savedUser ? (JSON.parse(savedUser) as AuthUser) : null;
    } catch {
      return null;
    }
  });
  const [token, setToken] = useState<string | null>(() => {
    return localStorage.getItem('novacart-token');
  });
  const [sessionExpired, setSessionExpired] = useState(false);

  const saveSession = useCallback((newUser: AuthUser, newToken: string) => {
    setUser(newUser);
    setToken(newToken);
    setSessionExpired(false);

    localStorage.setItem('novacart-user', JSON.stringify(newUser));
    localStorage.setItem('novacart-token', newToken);
  }, []);

  const logout = useCallback(() => {
    setUser(null);
    setToken(null);

    localStorage.removeItem('novacart-user');
    localStorage.removeItem('novacart-token');
  }, []);

  const clearSessionExpired = useCallback(() => {
    setSessionExpired(false);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      logout();
      setSessionExpired(true);
    });
    return () => {
      setUnauthorizedHandler(null);
    };
  }, [logout]);

  // Verify stored token on startup/change without breaking on offline errors.
  useEffect(() => {
    if (!token) return;
    let cancelled = false;

    getCurrentUser(token)
      .then((verifiedUser) => {
        if (cancelled) return;
        setUser(verifiedUser);
        localStorage.setItem('novacart-user', JSON.stringify(verifiedUser));
      })
      .catch(() => {
        // 401 responses are already cleared via setUnauthorizedHandler.
        // Transient network errors keep the current session intact.
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  const login = useCallback(async (email: string, password: string) => {
    const result = await loginUser(email, password);
    saveSession(result.user, result.token);
  }, [saveSession]);

  const register = useCallback(async (
    name: string,
    email: string,
    password: string
  ) => {
    const result = await registerUser(name, email, password);
    saveSession(result.user, result.token);
  }, [saveSession]);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        sessionExpired,
        clearSessionExpired,
        login,
        register,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error('useAuth must be used inside AuthProvider');
  }

  return context;
}
