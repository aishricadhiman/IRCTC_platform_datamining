import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CircleCheck, CircleX, Eye, EyeOff, UserPlus } from 'lucide-react';
import { authApi } from '../../shared/api/services';
import CaptchaField from '../../shared/ui/CaptchaField';
import { Alert, Spinner } from '../../shared/ui/Feedback';
import { useAuth } from './AuthContext';
import { useToast } from '../../shared/context/ToastContext';
import { useCaptcha, useDebounce, useDocumentTitle } from '../../shared/hooks/common';
import { detailsToErrors } from '../../shared/utils/booking';
import { GENDERS, INDIAN_STATES, OCCUPATIONS } from '../../shared/utils/constants';
import { addDays, todayIst } from '../../shared/utils/format';
import { nameProblem, passwordProblem, patterns } from '../../shared/utils/validators';

const STEPS = ['Basic Details', 'Personal Details', 'Address'];

const STEP_FIELDS = [
  ['username', 'fullName', 'password', 'confirmPassword'],
  ['gender', 'dob', 'occupation', 'email', 'mobile'],
  ['address.line1', 'address.city', 'address.state', 'address.pincode', 'terms', 'captcha'],
];

const INITIAL = {
  username: '',
  fullName: '',
  password: '',
  confirmPassword: '',
  gender: '',
  dob: '',
  occupation: '',
  nationality: 'India',
  email: '',
  mobile: '',
  address: { line1: '', city: '', state: '', pincode: '' },
  terms: false,
};

function validate(form, captchaText) {
  const e = {};
  if (!patterns.username.test(form.username)) e.username = 'Username must be 3-35 characters: letters, digits or underscore';
  const nameError = nameProblem(form.fullName, { max: 50, label: 'Full name' });
  if (nameError) e.fullName = nameError;
  const pw = passwordProblem(form.password);
  if (pw) e.password = pw;
  if (form.confirmPassword !== form.password) e.confirmPassword = 'Passwords do not match';
  if (!form.gender) e.gender = 'Select gender';
  if (!form.dob) e.dob = 'Enter date of birth';
  else if (form.dob > addDays(todayIst(), -Math.ceil(18 * 365.25))) e.dob = 'You must be at least 18 years old';
  if (!form.occupation) e.occupation = 'Select occupation';
  if (!patterns.email.test(form.email.trim())) e.email = 'Enter a valid email address';
  if (!patterns.mobile.test(form.mobile)) e.mobile = 'Enter a valid 10 digit mobile number';
  if (form.address.line1.trim().length < 3) e['address.line1'] = 'Enter your address';
  if (form.address.city.trim().length < 2) e['address.city'] = 'Enter city / town';
  if (!form.address.state) e['address.state'] = 'Select state';
  if (!patterns.pincode.test(form.address.pincode)) e['address.pincode'] = 'Enter a valid 6 digit PIN code';
  if (!form.terms) e.terms = 'Please accept the terms and conditions';
  if (!captchaText.trim()) e.captcha = 'Please enter the captcha';
  return e;
}

export default function RegisterPage() {
  useDocumentTitle('Create Your Account');
  const navigate = useNavigate();
  const toast = useToast();
  const { register, user, openLogin } = useAuth();
  const captcha = useCaptcha();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState(INITIAL);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [usernameStatus, setUsernameStatus] = useState(null);
  const debouncedUsername = useDebounce(form.username, 400);

  useEffect(() => {
    if (!patterns.username.test(debouncedUsername)) {
      setUsernameStatus(null);
      return undefined;
    }
    const controller = new AbortController();
    setUsernameStatus('checking');
    authApi
      .checkUsername(debouncedUsername, controller.signal)
      .then((res) => setUsernameStatus(res.available ? 'available' : 'taken'))
      .catch(() => setUsernameStatus(null));
    return () => controller.abort();
  }, [debouncedUsername]);

  // Captchas expire after five minutes, so load a fresh one on reaching the last step.
  useEffect(() => {
    if (step === STEPS.length - 1) captcha.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const set = (field, value) => {
    setErrors((e) => ({ ...e, [field]: undefined }));
    if (field.startsWith('address.')) setForm((f) => ({ ...f, address: { ...f.address, [field.slice(8)]: value } }));
    else setForm((f) => ({ ...f, [field]: value }));
  };

  const stepErrors = (index, all) => Object.fromEntries(Object.entries(all).filter(([key]) => STEP_FIELDS[index].includes(key)));

  const next = () => {
    const current = stepErrors(step, validate(form, captcha.text));
    if (step === 0 && usernameStatus === 'taken') current.username = 'This username is already taken';
    setErrors(current);
    if (Object.keys(current).length === 0) setStep((s) => s + 1);
  };

  const submit = async (event) => {
    event.preventDefault();
    if (step < STEPS.length - 1) {
      next();
      return;
    }
    const all = validate(form, captcha.text);
    if (Object.keys(all).length) {
      setErrors(all);
      const firstStep = STEP_FIELDS.findIndex((fields) => fields.some((f) => all[f]));
      setStep(firstStep);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const { confirmPassword, terms, ...payload } = form;
      const created = await register({ ...payload, email: form.email.trim(), ...captcha.payload });
      toast.success(`Welcome ${created.fullName}! Your account has been created.`);
      navigate('/');
    } catch (err) {
      const fieldErrors = detailsToErrors(err.details);
      if (err.code === 'INVALID_CAPTCHA' || err.code === 'CAPTCHA_EXPIRED') fieldErrors.captcha = err.message;
      setErrors(fieldErrors);
      setError(err);
      captcha.refresh();
      const firstStep = STEP_FIELDS.findIndex((fields) => fields.some((f) => fieldErrors[f]));
      if (firstStep >= 0) setStep(firstStep);
    } finally {
      setSubmitting(false);
    }
  };

  if (user) {
    return (
      <div className="container page narrow-page">
        <Alert tone="info" title="You are already logged in">
          You are logged in as {user.username}. <Link to="/">Go to home page</Link>
        </Alert>
      </div>
    );
  }

  const input = (name, label, props = {}) => {
    const value = name.startsWith('address.') ? form.address[name.slice(8)] : form[name];
    return (
      <div className="field">
        <label className="field-label" htmlFor={`reg-${name}`}>{label}<span className="required">*</span></label>
        <input id={`reg-${name}`} className="input" value={value} onChange={(e) => set(name, e.target.value)} aria-invalid={Boolean(errors[name])} {...props} />
        {errors[name] && <span className="field-error">{errors[name]}</span>}
      </div>
    );
  };

  return (
    <div className="container page register-page">
      <div className="register-intro">
        <UserPlus size={34} aria-hidden="true" />
        <div>
          <h1 className="page-title">Create Your Account</h1>
          <p className="page-subtitle">
            Already registered?{' '}
            <button type="button" className="btn-link" onClick={() => openLogin({ onSuccess: () => navigate('/') })}>
              Login here
            </button>
          </p>
        </div>
      </div>

      <ol className="stepper register-steps" aria-label="Registration steps">
        {STEPS.map((label, i) => (
          <li key={label} className={i < step ? 'done' : i === step ? 'current' : ''}>
            <span className="step-number">{i + 1}</span>
            {label}
          </li>
        ))}
      </ol>

      <form className="card register-card" onSubmit={submit} noValidate>
        <div className="card-body stack">
          {error && <Alert tone="error">{error.message}</Alert>}

          {step === 0 && (
            <div className="form-grid">
              <div className="field">
                <label className="field-label" htmlFor="reg-username">User Name<span className="required">*</span></label>
                <input id="reg-username" className="input" value={form.username} maxLength={35} onChange={(e) => set('username', e.target.value.trim())} aria-invalid={Boolean(errors.username)} autoComplete="username" />
                {usernameStatus === 'checking' && <span className="field-hint"><Spinner size={12} /> Checking availability...</span>}
                {usernameStatus === 'available' && <span className="field-hint tone-available"><CircleCheck size={13} /> Username is available</span>}
                {usernameStatus === 'taken' && <span className="field-error"><CircleX size={13} /> Username is already taken</span>}
                {errors.username && <span className="field-error">{errors.username}</span>}
              </div>
              {input('fullName', 'Full Name', { maxLength: 50, autoComplete: 'name' })}
              <div className="field">
                <label className="field-label" htmlFor="reg-password">Password<span className="required">*</span></label>
                <div className="input-group">
                  <input id="reg-password" className="input no-icon" type={showPassword ? 'text' : 'password'} value={form.password} maxLength={15} onChange={(e) => set('password', e.target.value)} aria-invalid={Boolean(errors.password)} autoComplete="new-password" />
                  <button type="button" className="icon-button input-action" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? 'Hide password' : 'Show password'}>
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                <span className="field-hint">8-15 characters with uppercase, lowercase and a digit</span>
                {errors.password && <span className="field-error">{errors.password}</span>}
              </div>
              {input('confirmPassword', 'Confirm Password', { type: 'password', maxLength: 15, autoComplete: 'new-password' })}
            </div>
          )}

          {step === 1 && (
            <div className="form-grid">
              <div className="field">
                <label className="field-label" htmlFor="reg-gender">Gender<span className="required">*</span></label>
                <select id="reg-gender" className="select" value={form.gender} onChange={(e) => set('gender', e.target.value)} aria-invalid={Boolean(errors.gender)}>
                  <option value="">Select Gender</option>
                  {GENDERS.map((g) => <option key={g.code} value={g.code}>{g.label}</option>)}
                </select>
                {errors.gender && <span className="field-error">{errors.gender}</span>}
              </div>
              {input('dob', 'Date of Birth', { type: 'date', max: addDays(todayIst(), -Math.ceil(18 * 365.25)) })}
              <div className="field">
                <label className="field-label" htmlFor="reg-occupation">Occupation<span className="required">*</span></label>
                <select id="reg-occupation" className="select" value={form.occupation} onChange={(e) => set('occupation', e.target.value)} aria-invalid={Boolean(errors.occupation)}>
                  <option value="">Select Occupation</option>
                  {OCCUPATIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
                {errors.occupation && <span className="field-error">{errors.occupation}</span>}
              </div>
              <div className="field">
                <label className="field-label" htmlFor="reg-nationality">Nationality</label>
                <select id="reg-nationality" className="select" value={form.nationality} onChange={(e) => set('nationality', e.target.value)}>
                  <option value="India">India</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              {input('email', 'Email', { type: 'email', autoComplete: 'email' })}
              <div className="field">
                <label className="field-label" htmlFor="reg-mobile">Mobile<span className="required">*</span></label>
                <div className="input-prefix">
                  <span>+91</span>
                  <input id="reg-mobile" className="input" inputMode="numeric" maxLength={10} value={form.mobile} onChange={(e) => set('mobile', e.target.value.replace(/\D/g, ''))} aria-invalid={Boolean(errors.mobile)} autoComplete="tel-national" />
                </div>
                {errors.mobile && <span className="field-error">{errors.mobile}</span>}
              </div>
            </div>
          )}

          {step === 2 && (
            <>
              <div className="form-grid">
                {input('address.line1', 'Flat / Door / Block No., Street', { maxLength: 100, autoComplete: 'street-address' })}
                {input('address.pincode', 'PIN Code', { inputMode: 'numeric', maxLength: 6, autoComplete: 'postal-code' })}
                {input('address.city', 'City / Town', { maxLength: 50, autoComplete: 'address-level2' })}
                <div className="field">
                  <label className="field-label" htmlFor="reg-state">State<span className="required">*</span></label>
                  <select id="reg-state" className="select" value={form.address.state} onChange={(e) => set('address.state', e.target.value)} aria-invalid={Boolean(errors['address.state'])}>
                    <option value="">Select State</option>
                    {INDIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                  {errors['address.state'] && <span className="field-error">{errors['address.state']}</span>}
                </div>
              </div>
              <CaptchaField captcha={captcha} error={errors.captcha} id="register-captcha" />
              <label className="check">
                <input type="checkbox" checked={form.terms} onChange={(e) => set('terms', e.target.checked)} />
                I have read and agree to the terms and conditions of use and the privacy policy.
              </label>
              {errors.terms && <span className="field-error">{errors.terms}</span>}
            </>
          )}
        </div>

        <div className="card-body booking-actions register-actions">
          {step > 0 ? (
            <button type="button" className="btn btn-outline" onClick={() => setStep((s) => s - 1)}>
              Previous
            </button>
          ) : (
            <span />
          )}
          {step < STEPS.length - 1 ? (
            <button type="submit" className="btn btn-primary">
              Continue
            </button>
          ) : (
            <button type="submit" className="btn btn-primary btn-lg" disabled={submitting}>
              {submitting ? 'Creating account...' : 'REGISTER'}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
