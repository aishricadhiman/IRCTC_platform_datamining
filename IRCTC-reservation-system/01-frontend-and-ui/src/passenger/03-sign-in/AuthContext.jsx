import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { tokenStore } from '../../shared/api/client';
import { authApi } from '../../shared/api/services';
import { useToast } from '../../shared/context/ToastContext';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const toast = useToast();
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState(() => (tokenStore.get() ? 'loading' : 'ready'));
  // When set, the login dialog is open. { reason?: string, onSuccess?: () => void }
  const [loginPrompt, setLoginPrompt] = useState(null);
  const userRef = useRef(null);
  userRef.current = user;

  useEffect(() => {
    if (!tokenStore.get()) return;
    authApi
      .me()
      .then(({ user: me }) => setUser(me))
      .catch(() => tokenStore.clear())
      .finally(() => setStatus('ready'));
  }, []);

  useEffect(() => {
    const onExpired = () => {
      tokenStore.clear();
      if (!userRef.current) return;
      setUser(null);
      toast.warning('Your session has expired. Please login again to continue.');
      setLoginPrompt({ reason: 'Your session has expired. Please login again.' });
    };
    window.addEventListener('irctc:session-expired', onExpired);
    return () => window.removeEventListener('irctc:session-expired', onExpired);
  }, [toast]);

  const login = useCallback(async (credentials) => {
    const { token, user: loggedIn } = await authApi.login(credentials);
    tokenStore.set(token);
    setUser(loggedIn);
    return loggedIn;
  }, []);

  const register = useCallback(async (payload) => {
    const { token, user: created } = await authApi.register(payload);
    tokenStore.set(token);
    setUser(created);
    return created;
  }, []);

  const logout = useCallback(async () => {
    await authApi.logout().catch(() => {});
    tokenStore.clear();
    setUser(null);
  }, []);

  const openLogin = useCallback((options = {}) => setLoginPrompt(options), []);
  const closeLogin = useCallback(() => setLoginPrompt(null), []);

  const value = useMemo(
    () => ({ user, status, isLoggedIn: Boolean(user), login, register, logout, setUser, loginPrompt, openLogin, closeLogin }),
    [user, status, login, register, logout, loginPrompt, openLogin, closeLogin],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
