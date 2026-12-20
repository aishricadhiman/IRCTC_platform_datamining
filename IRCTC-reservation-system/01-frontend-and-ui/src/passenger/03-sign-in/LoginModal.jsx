import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { authApi } from '../../shared/api/services';
import { useAuth } from './AuthContext';
import { useLanguage } from '../../shared/context/LanguageContext';
import { useToast } from '../../shared/context/ToastContext';
import { useCaptcha } from '../../shared/hooks/common';
import CaptchaField from '../../shared/ui/CaptchaField';
import { Alert } from '../../shared/ui/Feedback';
import Modal from '../../shared/ui/Modal';

const SHOW_DEMO_HINT = import.meta.env.VITE_SHOW_DEMO_HINT !== 'false';

function LoginForm({ prompt, onDone, onForgot }) {
  const { login } = useAuth();
  const { t } = useLanguage();
  const toast = useToast();
  const captcha = useCaptcha();
  const [form, setForm] = useState({ username: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const update = (field) => (e) => {
    setForm((f) => ({ ...f, [field]: e.target.value }));
    setErrors((er) => ({ ...er, [field]: undefined }));
  };

  const submit = async (event) => {
    event.preventDefault();
    const nextErrors = {};
    if (!form.username.trim()) nextErrors.username = t('Please enter your username');
    if (!form.password) nextErrors.password = t('Please enter your password');
    if (!captcha.text.trim()) nextErrors.captcha = t('Please enter the captcha');
    setErrors(nextErrors);
    setFormError('');
    if (Object.keys(nextErrors).length) return;

    setSubmitting(true);
    try {
      const user = await login({ username: form.username.trim(), password: form.password, ...captcha.payload });
      toast.success(`${t('Welcome')} ${user.fullName}!`);
      onDone(true);
    } catch (err) {
      if (err.code === 'INVALID_CAPTCHA' || err.code === 'CAPTCHA_EXPIRED') setErrors({ captcha: err.message });
      else setFormError(err.message);
      captcha.refresh();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="login-form">
      {prompt?.reason && <Alert tone="info">{t(prompt.reason)}</Alert>}
      {formError && <Alert tone="error">{formError}</Alert>}

      <div className="login-fields">
        <div className="login-field">
          <label className="visually-hidden" htmlFor="login-username">{t('User Name')}</label>
          <input id="login-username" className="login-input" value={form.username} onChange={update('username')} autoComplete="username" placeholder={t('User Name')} aria-invalid={Boolean(errors.username)} />
        </div>
        {errors.username && <span className="field-error">{errors.username}</span>}

        <div className="login-field">
          <label className="visually-hidden" htmlFor="login-password">{t('Password')}</label>
          <input
            id="login-password"
            className="login-input"
            type={showPassword ? 'text' : 'password'}
            value={form.password}
            onChange={update('password')}
            autoComplete="current-password"
            placeholder={t('Password')}
            aria-invalid={Boolean(errors.password)}
          />
          <button type="button" className="login-eye" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? 'Hide password' : 'Show password'}>
            {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        </div>
        {errors.password && <span className="field-error">{errors.password}</span>}
      </div>

      <button type="button" className="login-forgot" onClick={onForgot}>{t('FORGOT ACCOUNT DETAILS?')}</button>

      <CaptchaField captcha={captcha} error={errors.captcha} id="login-captcha" />

      <button type="submit" className="btn btn-primary btn-block login-submit" disabled={submitting}>
        {submitting ? t('Signing in...') : t('SIGN IN')}
      </button>

      <div className="login-actions">
        <Link to="/register" className="btn btn-secondary" onClick={() => onDone(false)}>{t('REGISTER')}</Link>
      </div>

      {SHOW_DEMO_HINT && (
        <p className="demo-hint">
          {t('Demo account (reference backend):')} <strong>demo</strong> / <strong>Demo@1234</strong>
        </p>
      )}
    </form>
  );
}

function ForgotPasswordForm({ onBack }) {
  const { t } = useLanguage();
  const [form, setForm] = useState({ username: '', email: '' });
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (!form.username.trim() || !form.email.trim()) {
      setError(t('Enter your username and registered email address.'));
      return;
    }
    setSubmitting(true);
    try {
      const res = await authApi.forgotPassword(form);
      setMessage(res.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit} className="stack" noValidate>
      <p className="muted">{t('Enter your username and the email address registered with your account.')}</p>
      {error && <Alert tone="error">{error}</Alert>}
      {message ? (
        <Alert tone="success">{message}</Alert>
      ) : (
        <>
          <div className="field">
            <label className="field-label" htmlFor="forgot-username">{t('User Name')}</label>
            <input id="forgot-username" className="input" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="forgot-email">{t('Registered Email')}</label>
            <input id="forgot-email" type="email" className="input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </div>
          <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
            {submitting ? t('Please wait...') : t('SUBMIT')}
          </button>
        </>
      )}
      <button type="button" className="btn-link" onClick={onBack}>{t('← Back to login')}</button>
    </form>
  );
}

export default function LoginModal() {
  const { loginPrompt, closeLogin } = useAuth();
  const { t } = useLanguage();
  const [view, setView] = useState('login');

  if (!loginPrompt) return null;

  const close = (loggedIn = false) => {
    const onSuccess = loginPrompt.onSuccess;
    closeLogin();
    setView('login');
    if (loggedIn) onSuccess?.();
  };

  return (
    <Modal
      open
      title={view === 'login' ? t('LOGIN') : t('FORGOT ACCOUNT DETAILS')}
      onClose={() => close(false)}
      size="sm"
      closeOnOverlay={false}
      className="login-dialog"
    >
      {view === 'login' ? (
        <LoginForm prompt={loginPrompt} onDone={close} onForgot={() => setView('forgot')} />
      ) : (
        <ForgotPasswordForm onBack={() => setView('login')} />
      )}
    </Modal>
  );
}
