import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import api from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('datastraw_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(() => Boolean(localStorage.getItem('datastraw_token')));

  const clearSession = useCallback(() => {
    localStorage.removeItem('datastraw_token');
    localStorage.removeItem('datastraw_user');
    setUser(null);
  }, []);

  const refreshMe = useCallback(async () => {
    const token = localStorage.getItem('datastraw_token');
    if (!token) {
      setLoading(false);
      return null;
    }
    try {
      const res = await api.get('/auth/me');
      const u = res.data.data;
      localStorage.setItem('datastraw_user', JSON.stringify(u));
      setUser(u);
      return u;
    } catch {
      clearSession();
      return null;
    } finally {
      setLoading(false);
    }
  }, [clearSession]);

  useEffect(() => {
    refreshMe();
    const handleUnauth = () => clearSession();
    window.addEventListener('datastraw:unauthorized', handleUnauth);
    return () => window.removeEventListener('datastraw:unauthorized', handleUnauth);
  }, [refreshMe, clearSession]);

  const login = async (email, password) => {
    const res = await api.post('/auth/login', { email, password });
    const { token, user: loggedUser } = res.data.data;
    localStorage.setItem('datastraw_token', token);
    localStorage.setItem('datastraw_user', JSON.stringify(loggedUser));
    setUser(loggedUser);
    return loggedUser;
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // ignore if token already expired
    } finally {
      clearSession();
    }
  };

  const hasRole = (...roles) => Boolean(user && roles.includes(user.role));
  const hasPermission = (perm) => Boolean(user?.permissions?.includes(perm));

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated: Boolean(user),
        login,
        logout,
        refreshMe,
        hasRole,
        hasPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
