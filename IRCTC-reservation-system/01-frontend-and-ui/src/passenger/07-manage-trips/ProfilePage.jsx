import { useState } from 'react';
import { Pencil } from 'lucide-react';
import { usersApi } from '../../shared/api/services';
import { Alert } from '../../shared/ui/Feedback';
import { useAuth } from '../03-sign-in/AuthContext';
import { useToast } from '../../shared/context/ToastContext';
import { useDocumentTitle } from '../../shared/hooks/common';
import { detailsToErrors } from '../../shared/utils/booking';
import { GENDERS, INDIAN_STATES, OCCUPATIONS } from '../../shared/utils/constants';
import { formatDate, formatDateTime } from '../../shared/utils/format';
import { nameProblem, patterns } from '../../shared/utils/validators';

const toForm = (user) => ({
  fullName: user.fullName ?? '',
  email: user.email ?? '',
  mobile: user.mobile ?? '',
  gender: user.gender ?? '',
  dob: user.dob ?? '',
  occupation: user.occupation ?? '',
  nationality: user.nationality ?? 'India',
  address: { line1: user.address?.line1 ?? '', city: user.address?.city ?? '', state: user.address?.state ?? '', pincode: user.address?.pincode ?? '' },
});

export default function ProfilePage() {
  useDocumentTitle('My Profile');
  const { user, setUser } = useAuth();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState(() => toForm(user));
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const set = (field, value) => {
    setErrors((e) => ({ ...e, [field]: undefined }));
    if (field.startsWith('address.')) setForm((f) => ({ ...f, address: { ...f.address, [field.slice(8)]: value } }));
    else setForm((f) => ({ ...f, [field]: value }));
  };

  const save = async (event) => {
    event.preventDefault();
    const next = {};
    const nameError = nameProblem(form.fullName, { max: 50, label: 'Full name' });
    if (nameError) next.fullName = nameError;
    if (!patterns.email.test(form.email)) next.email = 'Enter a valid email address';
    if (!patterns.mobile.test(form.mobile)) next.mobile = 'Enter a valid 10 digit mobile number';
    if (!patterns.pincode.test(form.address.pincode)) next['address.pincode'] = 'Enter a valid 6 digit PIN code';
    setErrors(next);
    if (Object.keys(next).length) return;

    setSaving(true);
    setError(null);
    try {
      const { user: updated } = await usersApi.update(form);
      setUser(updated);
      setForm(toForm(updated));
      setEditing(false);
      toast.success('Profile updated successfully.');
    } catch (err) {
      setErrors(detailsToErrors(err.details));
      setError(err);
    } finally {
      setSaving(false);
    }
  };

  const field = (name, label, props = {}) => (
    <div className="field">
      <label className="field-label" htmlFor={`profile-${name}`}>{label}</label>
      <input
        id={`profile-${name}`}
        className="input"
        value={name.startsWith('address.') ? form.address[name.slice(8)] : form[name]}
        onChange={(e) => set(name, e.target.value)}
        disabled={!editing}
        aria-invalid={Boolean(errors[name])}
        {...props}
      />
      {errors[name] && <span className="field-error">{errors[name]}</span>}
    </div>
  );

  return (
    <div className="stack">
      <div className="account-heading">
        <div>
          <h1 className="page-title">My Profile</h1>
          <p className="page-subtitle">Member since {formatDateTime(user.createdAt).split(' ')[0]}</p>
        </div>
        {!editing && (
          <button type="button" className="btn btn-outline" onClick={() => setEditing(true)}>
            <Pencil size={16} /> Edit Profile
          </button>
        )}
      </div>

      {error && <Alert tone="error">{error.message}</Alert>}

      <form className="card" onSubmit={save} noValidate>
        <div className="card-header">
          <h2 className="card-title">Basic Details</h2>
        </div>
        <div className="card-body form-grid">
          <div className="field">
            <span className="field-label">User Name</span>
            <input className="input" value={user.username} disabled />
          </div>
          {field('fullName', 'Full Name')}
          <div className="field">
            <label className="field-label" htmlFor="profile-gender">Gender</label>
            <select id="profile-gender" className="select" value={form.gender} onChange={(e) => set('gender', e.target.value)} disabled={!editing}>
              {GENDERS.map((g) => <option key={g.code} value={g.code}>{g.label}</option>)}
            </select>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="profile-dob">Date of Birth</label>
            {editing ? (
              <input id="profile-dob" type="date" className="input" value={form.dob} onChange={(e) => set('dob', e.target.value)} aria-invalid={Boolean(errors.dob)} />
            ) : (
              <input id="profile-dob" className="input" value={formatDate(form.dob, 'long')} disabled />
            )}
            {errors.dob && <span className="field-error">{errors.dob}</span>}
          </div>
          <div className="field">
            <label className="field-label" htmlFor="profile-occupation">Occupation</label>
            <select id="profile-occupation" className="select" value={form.occupation} onChange={(e) => set('occupation', e.target.value)} disabled={!editing}>
              <option value="">Select</option>
              {[...new Set([...OCCUPATIONS, form.occupation].filter(Boolean))].map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          </div>
          {field('nationality', 'Nationality')}
        </div>

        <div className="card-header">
          <h2 className="card-title">Contact Details</h2>
        </div>
        <div className="card-body form-grid">
          {field('email', 'Email', { type: 'email' })}
          {field('mobile', 'Mobile', { inputMode: 'numeric', maxLength: 10 })}
          {field('address.line1', 'Address')}
          {field('address.city', 'City / Town')}
          <div className="field">
            <label className="field-label" htmlFor="profile-state">State</label>
            <select id="profile-state" className="select" value={form.address.state} onChange={(e) => set('address.state', e.target.value)} disabled={!editing}>
              <option value="">Select State</option>
              {INDIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          {field('address.pincode', 'PIN Code', { inputMode: 'numeric', maxLength: 6 })}
        </div>

        {editing && (
          <div className="card-body booking-actions">
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                setForm(toForm(user));
                setErrors({});
                setEditing(false);
              }}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
