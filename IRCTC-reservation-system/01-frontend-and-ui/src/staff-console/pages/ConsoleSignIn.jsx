import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, LoaderCircle, RefreshCw, ShieldCheck } from 'lucide-react';
import { authApi } from '../../shared/api/services';
import { useConsole } from '../ConsoleContext';

// The console has its own sign-in: staff arrive at /console directly and must
// not be sent through the passenger login dialog.
export default function ConsoleSignIn({ notice }) {
  const { login, toast } = useConsole();
  const [form, setForm] = useState({ username: '', password: '', captchaText: '' });
  const [captcha, setCaptcha] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const loadCaptcha = useCallback(async () => {
    try {
      const next = await authApi.captcha();
      setCaptcha(next);
      // CAPTCHA_DEBUG returns the answer so local demos are not a typing test.
      setForm((f) => ({ ...f, captchaText: next.answer ?? '' }));
    } catch {
      setCaptcha(null);
    }
  }, []);

  useEffect(() => {
    loadCaptcha();
  }, [loadCaptcha]);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const user = await login({
        username: form.username.trim(),
        password: form.password,
        captchaId: captcha?.captchaId,
        captchaText: form.captchaText.trim(),
      });
      toast.success(`Signed in as ${user.username}`);
    } catch (err) {
      setError(err);
      loadCaptcha();
    } finally {
      setBusy(false);
    }
  };

  const set = (key) => (event) => setForm((f) => ({ ...f, [key]: event.target.value }));

  return (
    <div className="cx-signin">
      <div className="cx-signin-panel">
        <p className="eyebrow cx-signin-eyebrow">Staff Console</p>
        <h1>Staff sign in</h1>
        <p className="cx-signin-sub">
          Reservation and operations tools. Passenger accounts cannot sign in here.
        </p>

        {notice && <p className="cx-signin-notice">{notice}</p>}

        <form className="stack" onSubmit={submit}>
          <label className="field">
            <span className="field-label">Staff username</span>
            <input className="input" value={form.username} onChange={set('username')} autoComplete="username" required autoFocus />
          </label>
          <label className="field">
            <span className="field-label">Password</span>
            <input
              className="input"
              type="password"
              value={form.password}
              onChange={set('password')}
              autoComplete="current-password"
              required
            />
          </label>
          {captcha && (
            <div className="cx-captcha">
              <img src={captcha.image} alt="Characters to type for verification" />
              <label className="field">
                <span className="field-label">Verification code</span>
                <input className="input mono" value={form.captchaText} onChange={set('captchaText')} required />
              </label>
              <button type="button" className="cx-icon-btn" onClick={loadCaptcha} aria-label="Get a new verification image">
                <RefreshCw size={16} />
              </button>
            </div>
          )}
          {error && (
            <p className="cx-signin-error" role="alert">
              {error.message}
            </p>
          )}
          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
            {busy ? <LoaderCircle size={17} className="cx-spin" aria-hidden="true" /> : <ShieldCheck size={17} aria-hidden="true" />}
            {busy ? 'Checking…' : 'Sign in'}
            {!busy && <ArrowRight size={16} aria-hidden="true" />}
          </button>
        </form>

        <p className="cx-signin-hint small muted">
          Development accounts: <code className="mono">admin / Admin@1234</code> (full access) ·{' '}
          <code className="mono">counter1 / Counter@1234</code> (counter staff)
        </p>
      </div>
    </div>
  );
}
