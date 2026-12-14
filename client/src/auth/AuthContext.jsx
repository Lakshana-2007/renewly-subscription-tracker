import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../api/client.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    const handleUnauthorized = () => {
      setUser(null);
      setError('Your session expired. Please sign in again.');
      setNotice('');
    };
    window.addEventListener('renewly:unauthorized', handleUnauthorized);

    api.me()
      .then(({ user: currentUser }) => {
        if (active) setUser(currentUser);
      })
      .catch((requestError) => {
        if (active && requestError.status !== 401) setError(requestError.message);
      })
      .finally(() => {
        if (active) setChecking(false);
      });

    return () => {
      active = false;
      window.removeEventListener('renewly:unauthorized', handleUnauthorized);
    };
  }, []);

  const value = useMemo(() => ({
    user,
    checking,
    error,
    notice,
    async login(credentials) {
      setError('');
      setNotice('');
      try {
        const result = await api.login(credentials);
        setUser(result.user);
        return result.user;
      } catch (requestError) {
        setError(requestError.message);
        throw requestError;
      }
    },
    async register(details) {
      setError('');
      setNotice('');
      try {
        const result = await api.register(details);
        setUser(result.user);
        setNotice('Account created successfully.');
        return result.user;
      } catch (requestError) {
        setError(requestError.message);
        throw requestError;
      }
    },
    async logout() {
      setError('');
      setNotice('');
      try {
        await api.logout();
      } catch (requestError) {
        setError(requestError.message);
        throw requestError;
      } finally {
        setUser(null);
      }
    },
  }), [user, checking, error, notice]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
