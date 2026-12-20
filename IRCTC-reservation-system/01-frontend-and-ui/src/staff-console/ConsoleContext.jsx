import { createContext, useContext, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../passenger/03-sign-in/AuthContext';
import { useToast } from '../shared/context/ToastContext';

const ConsoleContext = createContext(null);

// Capabilities the console gates on. `staff` can run the counter; only `admin`
// may reshape the product (train master data, inventory, roles, settings).
const ADMIN_ONLY = new Set(['train.edit', 'inventory.edit', 'chart.prepare.force', 'user.role', 'settings.edit']);

const NOOP_TOAST = { success: () => {}, error: () => {}, warning: () => {}, info: () => {}, dismiss: () => {} };

export function ConsoleProvider({ children }) {
  const auth = useAuth() ?? {};
  const toast = useToast() ?? NOOP_TOAST;
  const { user, status } = auth;
  const role = user?.role ?? null;
  const { pathname } = useLocation();

  // ConsoleApp is mounted by the app router under a splat route, so relative
  // links resolve against the whole URL. Deriving the mount point from the
  // current path keeps the nav correct wherever the console is mounted.
  const basePath = useMemo(() => {
    const stripped = pathname.replace(/\/(bookings|trains|users|payments|reports|announcements|audit)(\/[^/]*)*\/?$/, '');
    return stripped.replace(/\/$/, '') || '/console';
  }, [pathname]);

  const value = useMemo(() => {
    const isAdmin = role === 'admin';
    const isStaff = role === 'staff' || isAdmin;
    return {
      user,
      role,
      basePath,
      path: (suffix = '') => `${basePath}${suffix ? `/${suffix.replace(/^\//, '')}` : ''}`,
      isAdmin,
      isStaff,
      authStatus: status ?? 'ready',
      login: auth.login,
      logout: auth.logout,
      toast,
      can: (capability) => (ADMIN_ONLY.has(capability) ? isAdmin : isStaff),
      // Shown in the tooltip when a control is disabled by the role gate.
      denialReason: (capability) =>
        ADMIN_ONLY.has(capability)
          ? 'Admins only — your account has the staff role, which can run the counter but not change master data.'
          : 'Your account does not have permission for this action.',
    };
  }, [user, role, status, basePath, auth.login, auth.logout, toast]);

  return <ConsoleContext.Provider value={value}>{children}</ConsoleContext.Provider>;
}

export function useConsole() {
  const ctx = useContext(ConsoleContext);
  if (!ctx) throw new Error('useConsole must be used inside <ConsoleProvider>');
  return ctx;
}
