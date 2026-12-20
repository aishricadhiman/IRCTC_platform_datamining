import { useState } from 'react';
import { Pencil, Plus, Trash2, Users } from 'lucide-react';
import { usersApi } from '../../shared/api/services';
import { Alert, EmptyState, LoadingBlock } from '../../shared/ui/Feedback';
import Modal from '../../shared/ui/Modal';
import { useMeta } from '../../shared/context/MetaContext';
import { useToast } from '../../shared/context/ToastContext';
import { useDocumentTitle } from '../../shared/hooks/common';
import { useApi } from '../../shared/hooks/useApi';
import { detailsToErrors } from '../../shared/utils/booking';
import { GENDERS } from '../../shared/utils/constants';
import { nameProblem } from '../../shared/utils/validators';

const BERTHS = ['LB', 'MB', 'UB', 'SL', 'SU', 'WS'];
const blank = { name: '', age: '', gender: '', berthPreference: '', foodChoice: '' };

function PassengerFormModal({ initial, onClose, onSaved }) {
  const meta = useMeta();
  const toast = useToast();
  const [form, setForm] = useState(initial ? { ...blank, ...initial, age: String(initial.age) } : blank);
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
    const nameError = nameProblem(form.name);
    if (nameError) next.name = nameError;
    const age = Number(form.age);
    if (!form.age || !Number.isInteger(age) || age < 5 || age > 125) next.age = 'Enter age between 5 and 125';
    if (!form.gender) next.gender = 'Select gender';
    setErrors(next);
    if (Object.keys(next).length) return;

    setSaving(true);
    try {
      const payload = { name: form.name.trim(), age, gender: form.gender, berthPreference: form.berthPreference, foodChoice: form.foodChoice };
      const { passenger } = initial ? await usersApi.updateMasterPassenger(initial.id, payload) : await usersApi.addMasterPassenger(payload);
      toast.success(initial ? 'Passenger updated.' : 'Passenger added to your master list.');
      onSaved(passenger);
    } catch (err) {
      setErrors(detailsToErrors(err.details));
      setError(err);
      setSaving(false);
    }
  };

  return (
    <Modal open title={initial ? 'EDIT PASSENGER' : 'ADD PASSENGER'} onClose={onClose} size="sm">
      <form className="stack" onSubmit={submit} noValidate>
        {error && <Alert tone="error">{error.message}</Alert>}
        <div className="field">
          <label className="field-label" htmlFor="mp-name">Name<span className="required">*</span></label>
          <input id="mp-name" className="input" maxLength={16} value={form.name} onChange={set('name')} aria-invalid={Boolean(errors.name)} />
          {errors.name && <span className="field-error">{errors.name}</span>}
        </div>
        <div className="form-grid two">
          <div className="field">
            <label className="field-label" htmlFor="mp-age">Age<span className="required">*</span></label>
            <input id="mp-age" className="input" inputMode="numeric" maxLength={3} value={form.age} onChange={(e) => set('age')({ target: { value: e.target.value.replace(/\D/g, '') } })} aria-invalid={Boolean(errors.age)} />
            {errors.age && <span className="field-error">{errors.age}</span>}
          </div>
          <div className="field">
            <label className="field-label" htmlFor="mp-gender">Gender<span className="required">*</span></label>
            <select id="mp-gender" className="select" value={form.gender} onChange={set('gender')} aria-invalid={Boolean(errors.gender)}>
              <option value="">Select</option>
              {GENDERS.map((g) => <option key={g.code} value={g.code}>{g.label}</option>)}
            </select>
            {errors.gender && <span className="field-error">{errors.gender}</span>}
          </div>
        </div>
        <div className="form-grid two">
          <div className="field">
            <label className="field-label" htmlFor="mp-berth">Berth Preference</label>
            <select id="mp-berth" className="select" value={form.berthPreference} onChange={set('berthPreference')}>
              <option value="">No Preference</option>
              {BERTHS.map((b) => <option key={b} value={b}>{meta.berthTypes[b] ?? b}</option>)}
            </select>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="mp-food">Food Choice</label>
            <select id="mp-food" className="select" value={form.foodChoice} onChange={set('foodChoice')}>
              <option value="">Not specified</option>
              {meta.foodChoices.map((f) => <option key={f.code} value={f.code}>{f.label}</option>)}
            </select>
          </div>
        </div>
        <div className="booking-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Save Passenger'}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function MasterListPage() {
  useDocumentTitle('Master Passenger List');
  const meta = useMeta();
  const toast = useToast();
  const { data, error, loading, reload, setData } = useApi(() => usersApi.masterPassengers(), []);
  const [editing, setEditing] = useState(null);
  const passengers = data?.passengers ?? [];

  const remove = async (passenger) => {
    if (!window.confirm(`Remove ${passenger.name} from your master list?`)) return;
    try {
      await usersApi.deleteMasterPassenger(passenger.id);
      setData((d) => ({ passengers: d.passengers.filter((p) => p.id !== passenger.id) }));
      toast.success('Passenger removed.');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const saved = (passenger) => {
    setData((d) => {
      const list = d?.passengers ?? [];
      return { passengers: list.some((p) => p.id === passenger.id) ? list.map((p) => (p.id === passenger.id ? passenger : p)) : [...list, passenger] };
    });
    setEditing(null);
  };

  return (
    <div className="stack">
      <div className="account-heading">
        <div>
          <h1 className="page-title">Master Passenger List</h1>
          <p className="page-subtitle">Save frequent travellers to fill passenger details in one click while booking.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}>
          <Plus size={18} /> Add Passenger
        </button>
      </div>

      {loading && !data && <LoadingBlock />}
      {error && <Alert tone="error" onRetry={reload}>{error.message}</Alert>}
      {data && passengers.length === 0 && (
        <div className="card">
          <EmptyState icon={Users} title="No saved passengers">
            Add passengers you travel with often.
          </EmptyState>
        </div>
      )}
      {passengers.length > 0 && (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>#</th>
                <th>Name</th>
                <th>Age</th>
                <th>Gender</th>
                <th>Berth Preference</th>
                <th>Food Choice</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {passengers.map((p, i) => (
                <tr key={p.id}>
                  <td>{i + 1}</td>
                  <td><strong>{p.name}</strong></td>
                  <td>{p.age}</td>
                  <td>{GENDERS.find((g) => g.code === p.gender)?.label}</td>
                  <td>{p.berthPreference ? meta.berthTypes[p.berthPreference] ?? p.berthPreference : 'No Preference'}</td>
                  <td>{p.foodChoice ? meta.foodLabel(p.foodChoice) : '-'}</td>
                  <td className="text-right nowrap">
                    <button type="button" className="icon-button" onClick={() => setEditing(p)} aria-label={`Edit ${p.name}`}>
                      <Pencil size={16} />
                    </button>
                    <button type="button" className="icon-button tone-waitlist" onClick={() => remove(p)} aria-label={`Delete ${p.name}`}>
                      <Trash2 size={16} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editing && <PassengerFormModal initial={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={saved} />}
    </div>
  );
}
