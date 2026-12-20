import { useEffect, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { PanelLeft, ShieldAlert } from 'lucide-react';
import Sidebar from './components/Sidebar';
import Topbar from './components/Topbar';
import ConsoleSignIn from './pages/ConsoleSignIn';
import { BlockSkeleton } from './components/DataStates';
import { useConsole } from './ConsoleContext';

export default function ConsoleShell() {
  const { user, isStaff, authStatus, logout } = useConsole();
  const searchRef = useRef(null);
  const mainRef = useRef(null);
  const [navOpen, setNavOpen] = useState(false);
  const location = useLocation();

  // `/` focuses the global search from anywhere that is not already a field.
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable) return;
      event.preventDefault();
      searchRef.current?.focus();
      searchRef.current?.select();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    setNavOpen(false);
    mainRef.current?.scrollTo({ top: 0 });
  }, [location.pathname]);

  if (authStatus === 'loading') {
    return (
      <div className="cx-boot">
        <BlockSkeleton height={120} label="Checking your session" />
      </div>
    );
  }

  if (!user) return <ConsoleSignIn />;

  if (!isStaff) {
    return (
      <div className="cx-signin">
        <div className="cx-signin-panel cx-denied">
          <span className="cx-denied-icon" aria-hidden="true">
            <ShieldAlert size={22} />
          </span>
          <h1>No console access</h1>
          <p className="cx-signin-sub">
            <strong>{user.fullName ?? user.username}</strong> is signed in as{' '}
            <strong>{user.role ?? 'a passenger account'}</strong>. The staff console needs the <code className="mono">staff</code> or{' '}
            <code className="mono">admin</code> role.
          </p>
          <button type="button" className="btn btn-outline" onClick={() => logout?.()}>
            Sign in with a different account
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={`cx-shell${navOpen ? ' is-nav-open' : ''}`}>
      <a className="cx-skip" href="#cx-main">
        Skip to content
      </a>
      <button
        type="button"
        className="cx-nav-toggle"
        onClick={() => setNavOpen((open) => !open)}
        aria-expanded={navOpen}
        aria-label={navOpen ? 'Hide navigation' : 'Show navigation'}
      >
        <PanelLeft size={18} />
      </button>
      <Sidebar />
      {navOpen && <div className="cx-nav-scrim" onClick={() => setNavOpen(false)} aria-hidden="true" />}
      <div className="cx-main-col">
        <Topbar searchRef={searchRef} />
        <main className="cx-main" id="cx-main" ref={mainRef} tabIndex={-1}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
