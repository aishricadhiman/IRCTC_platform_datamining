import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { useAuth } from './AuthContext';
import { EmptyState, LoadingBlock } from '../../shared/ui/Feedback';

// Guards account and booking pages. Instead of redirecting, it opens the login
// dialog in place (like IRCTC) and renders the page once the user signs in.
export default function RequireAuth() {
  const { user, status, openLogin, loginPrompt } = useAuth();
  const location = useLocation();

  useEffect(() => {
    if (status === 'ready' && !user) openLogin({ reason: 'Please login to continue.' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, user, location.pathname]);

  if (status === 'loading') return <LoadingBlock label="Checking your session..." />;
  if (user) return <Outlet />;

  return (
    <div className="container page">
      <div className="card">
        <EmptyState
          icon={Lock}
          title="Login required"
          action={
            !loginPrompt && (
              <button type="button" className="btn btn-primary" onClick={() => openLogin()}>
                Login
              </button>
            )
          }
        >
          Please login with your IRCTC account to access this page.
        </EmptyState>
      </div>
    </div>
  );
}
