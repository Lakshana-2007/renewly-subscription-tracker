import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../api/client.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const handleUnauthorized = () => {
      setUser(null);
      setError('Your session has expired. Sign in again.');
    };
    window.addEventListener('renewly:unauthorized', handleUnauthorized);
    api.me()
      .then(({ user: currentUser }) => {
        if (active) setUser(currentUser);
      })
      .catch((err) => {
        if (active && err.status !== 401) setError(err.message);
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
      window.removeEventListener('renewly:unauthorized', handleUnauthorized);
    };
  }, []);

  const login = useCallback(async (credentials) => {
    const response = await api.login(credentials);
    setError('');
    setUser(response.user);
  }, []);

  const register = useCallback(async (details) => {
    const response = await api.register(details);
    setError('');
    setUser(response.user);
  }, []);

  const logout = useCallback(async () => {
    await api.logout();
    setUser(null);
    setError('');
  }, []);

  const value = useMemo(() => ({
    user,
    checking,
    error,
    login,
    register,
    logout,
  }), [user, checking, error, login, register, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
