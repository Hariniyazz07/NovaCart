
import {
  createContext,
  useContext,
  useState,
  type ReactNode,
} from 'react';

import {
  loginUser,
  registerUser,
  type AuthUser,
} from '../services/api';

interface AuthContextType {
  user: AuthUser | null;
  token: string | null;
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

    return savedUser ? JSON.parse(savedUser) as AuthUser : null;
  } catch {
    return null;
  }
});
  const [token, setToken] = useState<string | null>(() => {
    return localStorage.getItem('novacart-token');
  });

  const saveSession = (newUser: AuthUser, newToken: string) => {
    setUser(newUser);
    setToken(newToken);

    localStorage.setItem('novacart-user', JSON.stringify(newUser));
    localStorage.setItem('novacart-token', newToken);
  };

  const login = async (email: string, password: string) => {
    const result = await loginUser(email, password);
    saveSession(result.user, result.token);
  };

  const register = async (
    name: string,
    email: string,
    password: string
  ) => {
    const result = await registerUser(name, email, password);
    saveSession(result.user, result.token);
  };

  const logout = () => {
    setUser(null);
    setToken(null);

    localStorage.removeItem('novacart-user');
    localStorage.removeItem('novacart-token');
  };

  return (
    <AuthContext.Provider
      value={{ user, token, login, register, logout }}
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
