import { useState } from 'react';
import { usersApi } from '../../shared/api/services';
import { Alert } from '../../shared/ui/Feedback';
import { useToast } from '../../shared/context/ToastContext';
import { useDocumentTitle } from '../../shared/hooks/common';
import { detailsToErrors } from '../../shared/utils/booking';
import { passwordProblem } from '../../shared/utils/validators';

const EMPTY = { currentPassword: '', newPassword: '', confirmPassword: '' };

export default function ChangePasswordPage() {
  useDocumentTitle('Change Password');
  const toast = useToast();
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const set = (field) => (e) => {
    setForm((f) => ({ ...f, [field]: e.target.value }));
    setErrors((er) => ({ ...er, [field]: undefined }));
  };

  const submit = async (event) => {
    event.preventDefault();
    const next = {};
    if (!form.currentPassword) next.currentPassword = 'Enter your current password';
    const problem = passwordProblem(form.newPassword);
    if (problem) next.newPassword = problem;
    else if (form.newPassword === form.currentPassword) next.newPassword = 'New password must be different from the current password';
    if (form.confirmPassword !== form.newPassword) next.confirmPassword = 'Passwords do not match';
    setErrors(next);
    setError(null);
    if (Object.keys(next).length) return;

    setSaving(true);
    try {
      await usersApi.changePassword({ currentPassword: form.currentPassword, newPassword: form.newPassword });
      toast.success('Your password has been changed successfully.');
      setForm(EMPTY);
    } catch (err) {
      setErrors(detailsToErrors(err.details));
      setError(err);
    } finally {
      setSaving(false);
    }
  };

  const input = (name, label, autoComplete) => (
    <div className="field">
      <label className="field-label" htmlFor={`cp-${name}`}>{label}</label>
      <input id={`cp-${name}`} type="password" className="input" value={form[name]} onChange={set(name)} autoComplete={autoComplete} aria-invalid={Boolean(errors[name])} />
      {errors[name] && <span className="field-error">{errors[name]}</span>}
    </div>
  );

  return (
    <div className="stack">
      <div>
        <h1 className="page-title">Change Password</h1>
        <p className="page-subtitle">Use 8-15 characters with at least one uppercase letter, one lowercase letter and one digit.</p>
      </div>
      <form className="card card-body stack narrow-form" onSubmit={submit} noValidate>
        {error && <Alert tone="error">{error.message}</Alert>}
        {input('currentPassword', 'Current Password', 'current-password')}
        {input('newPassword', 'New Password', 'new-password')}
        {input('confirmPassword', 'Confirm New Password', 'new-password')}
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? 'Updating...' : 'Update Password'}
        </button>
      </form>
    </div>
  );
}
