import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, getStoredToken, invalidateUserCache, setStoredToken } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => getStoredToken());
  const [user, setUser] = useState(null);
  const [rules, setRules] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sessionNotice, setSessionNotice] = useState('');

  const refreshMe = useCallback(async () => {
    const activeToken = getStoredToken();
    if (!activeToken) {
      setUser(null);
      return null;
    }
    const profile = await api.getMe();
    setUser(profile);
    return profile;
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        const [rulesData, meData] = await Promise.all([
          api.getRules().catch(() => null),
          getStoredToken() ? api.getMe().catch(() => null) : Promise.resolve(null),
        ]);
        if (cancelled) return;
        if (rulesData) setRules(rulesData);
        if (meData) {
          setUser(meData);
        } else if (getStoredToken()) {
          setStoredToken(null);
          setToken(null);
          setUser(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    init();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    function handleUnauthorized() {
      setToken(null);
      setUser(null);
      setSessionNotice('Your session expired or became invalid. Please sign in again.');
    }
    window.addEventListener('skillswap:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('skillswap:unauthorized', handleUnauthorized);
  }, []);

  const login = useCallback(async (email, password) => {
    setSessionNotice('');
    const result = await api.login({ email, password });
    setStoredToken(result.token);
    setToken(result.token);
    const fullProfile = await api.getMe();
    setUser(fullProfile);
    return fullProfile;
  }, []);

  const register = useCallback(
    async (payload) => {
      setSessionNotice('');
      const created = await api.register(payload);
      await login(payload.email, payload.password);
      return created;
    },
    [login]
  );

  const logout = useCallback(() => {
    setStoredToken(null);
    setToken(null);
    setUser(null);
    invalidateUserCache();
  }, []);

  return (
    <AuthContext.Provider
      value={{
        token,
        user,
        rules,
        loading,
        sessionNotice,
        clearSessionNotice: () => setSessionNotice(''),
        login,
        register,
        logout,
        refreshMe,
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
