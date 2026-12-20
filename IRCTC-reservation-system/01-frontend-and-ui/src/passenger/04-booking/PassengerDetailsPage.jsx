import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Baby, Info, Plus, Trash2, UserPlus, Users } from 'lucide-react';
import { bookingsApi, trainsApi, usersApi } from '../../shared/api/services';
import FareSummary from './FareSummary';
import JourneySummary from './JourneySummary';
import { Alert, EmptyState, PageLoader } from '../../shared/ui/Feedback';
import Stepper from './Stepper';
import { useAuth } from '../03-sign-in/AuthContext';
import { useBooking } from './BookingContext';
import { useMeta } from '../../shared/context/MetaContext';
import { useToast } from '../../shared/context/ToastContext';
import { useDocumentTitle } from '../../shared/hooks/common';
import { useApi } from '../../shared/hooks/useApi';
import {
  detailsToErrors,
  emptyInfant,
  emptyPassenger,
  estimateFare,
  initialPassengerForm,
  journeyFromDraft,
  newKey,
  toBookingPayload,
} from '../../shared/utils/booking';
import { GENDERS } from '../../shared/utils/constants';
import { patterns, validateInfant, validatePassenger } from '../../shared/utils/validators';

export default function PassengerDetailsPage() {
  useDocumentTitle('Passenger Details');
  const { draft } = useBooking();
  if (!draft) {
    return (
      <div className="container page">
        <div className="card">
          <EmptyState icon={Users} title="No journey selected" action={<Link className="btn btn-primary" to="/">Search Trains</Link>}>
            Search for a train and click <strong>Book Now</strong> to enter passenger details.
          </EmptyState>
        </div>
      </div>
    );
  }
  return <PassengerDetailsForm draft={draft} />;
}

function PassengerDetailsForm({ draft }) {
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const { updateDraft } = useBooking();
  const meta = useMeta();

  const catering = meta.hasCatering(draft.train.trainType);
  const classInfo = meta.classInfo(draft.classCode);
  const maxPassengers = meta.quotaInfo(draft.quota)?.maxPassengers ?? 6;
  const maxInfants = meta.rules.maxInfants ?? 2;

  const [form, setForm] = useState(() => draft.form ?? initialPassengerForm(draft, user));
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const masterList = useApi(() => usersApi.masterPassengers(), []);
  const schedule = useApi((signal) => trainsApi.schedule(draft.train.trainNumber, signal), [draft.train.trainNumber]);

  const boardingOptions = useMemo(() => {
    const stops = schedule.data?.stops ?? [];
    const start = stops.findIndex((s) => s.code === draft.train.from.code);
    const end = stops.findIndex((s, i) => i > start && s.code === draft.train.to.code);
    if (start < 0 || end < 0) return [];
    return stops.slice(start, end);
  }, [schedule.data, draft.train.from.code, draft.train.to.code]);

  const estimate = estimateFare({
    farePerAdult: draft.farePerAdult,
    passengers: form.passengers.length,
    isAc: classInfo?.ac,
    paymentMethod: form.paymentMethod,
    travelInsurance: form.travelInsurance,
  });

  const setField = (path, value) => {
    setErrors((e) => ({ ...e, [path]: undefined }));
    setForm((current) => {
      const [section, index, field] = path.split('.');
      if (field === undefined) return { ...current, [section]: typeof current[section] === 'object' && index ? { ...current[section], [index]: value } : value };
      const rows = [...current[section]];
      rows[Number(index)] = { ...rows[Number(index)], [field]: value };
      return { ...current, [section]: rows };
    });
  };

  const addPassenger = (preset) => {
    if (form.passengers.length >= maxPassengers) {
      toast.warning(`Maximum ${maxPassengers} passengers are allowed in this quota.`);
      return;
    }
    setForm((current) => {
      // Fill the first empty row before adding a new one.
      const emptyIndex = preset ? current.passengers.findIndex((p) => !p.name && !p.age && !p.gender) : -1;
      const row = preset
        ? {
            key: newKey(),
            name: preset.name,
            age: String(preset.age),
            gender: preset.gender,
            nationality: preset.nationality || 'India',
            berthPreference: classInfo?.berthPreferences.includes(preset.berthPreference) ? preset.berthPreference : '',
            foodChoice: catering ? preset.foodChoice || '' : '',
          }
        : emptyPassenger();
      if (emptyIndex >= 0) {
        const passengers = [...current.passengers];
        passengers[emptyIndex] = row;
        return { ...current, passengers };
      }
      return { ...current, passengers: [...current.passengers, row] };
    });
  };

  const removeRow = (section, index) => {
    setForm((current) => ({ ...current, [section]: current[section].filter((_, i) => i !== index) }));
    setErrors({});
  };

  const validate = () => {
    const next = {};
    form.passengers.forEach((p, i) => {
      Object.entries(validatePassenger(p, { catering, quota: draft.quota })).forEach(([field, message]) => {
        next[`passengers.${i}.${field}`] = message;
      });
    });
    form.infants.forEach((inf, i) => {
      Object.entries(validateInfant(inf)).forEach(([field, message]) => {
        next[`infants.${i}.${field}`] = message;
      });
    });
    if (!patterns.mobile.test(form.contact.mobile.trim())) next['contact.mobile'] = 'Enter a valid 10 digit mobile number';
    if (!patterns.email.test(form.contact.email.trim())) next['contact.email'] = 'Enter a valid email address';
    if (form.travelInsurance === null) next.travelInsurance = 'Please choose whether you want travel insurance';
    return next;
  };

  const submit = async (event) => {
    event.preventDefault();
    setServerError(null);
    const next = validate();
    setErrors(next);
    if (Object.keys(next).length) {
      toast.error('Please correct the highlighted fields.');
      document.querySelector('[aria-invalid="true"]')?.focus();
      return;
    }
    setSubmitting(true);
    try {
      const quote = await bookingsApi.quote(toBookingPayload(draft, form));
      updateDraft({ form, quote });
      navigate('/booking/review');
    } catch (err) {
      setErrors(detailsToErrors(err.details));
      setServerError(err);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSubmitting(false);
    }
  };

  const e = (path) => errors[path];
  const addedNames = new Set(form.passengers.map((p) => p.name.trim().toUpperCase()));

  return (
    <div className="container page booking-page">
      {submitting && <PageLoader />}
      <Stepper current={0} />
      <JourneySummary journey={journeyFromDraft(draft)} availability={draft.availability}>
        <div className="boarding-select">
          <label className="field-label" htmlFor="boarding-station">
            Boarding Station
          </label>
          <select
            id="boarding-station"
            className="select"
            value={form.boardingStation}
            onChange={(ev) => setField('boardingStation', ev.target.value)}
            disabled={!boardingOptions.length}
          >
            {boardingOptions.length ? (
              boardingOptions.map((stop) => (
                <option key={stop.code} value={stop.code}>
                  {stop.name} ({stop.code}) | Departure {stop.departure} | Day {stop.day}
                </option>
              ))
            ) : (
              <option value={draft.train.from.code}>
                {draft.train.from.name} ({draft.train.from.code})
              </option>
            )}
          </select>
        </div>
      </JourneySummary>

      <form className="booking-layout" onSubmit={submit} noValidate>
        <div className="booking-main">
          {serverError && (
            <Alert tone="error" title="Could not continue">
              {serverError.message}
            </Alert>
          )}

          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Passenger Details</h2>
              <span className="muted small">Max {maxPassengers} passengers</span>
            </div>
            <div className="card-body stack">
              {masterList.data?.passengers?.length > 0 && (
                <div className="master-chips">
                  <span className="small muted">Add from Master List:</span>
                  {masterList.data.passengers.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className="chip"
                      disabled={addedNames.has(p.name)}
                      onClick={() => addPassenger(p)}
                    >
                      <UserPlus size={14} aria-hidden="true" /> {p.name} ({p.age}, {p.gender})
                    </button>
                  ))}
                </div>
              )}

              {form.passengers.map((p, i) => (
                <fieldset key={p.key} className="passenger-row">
                  <legend className="passenger-index">{i + 1}</legend>
                  <div className="field passenger-name">
                    <label className="field-label" htmlFor={`p-${i}-name`}>Name<span className="required">*</span></label>
                    <input id={`p-${i}-name`} className="input" maxLength={16} value={p.name} placeholder="Passenger Name" onChange={(ev) => setField(`passengers.${i}.name`, ev.target.value)} aria-invalid={Boolean(e(`passengers.${i}.name`))} />
                    {e(`passengers.${i}.name`) && <span className="field-error">{e(`passengers.${i}.name`)}</span>}
                  </div>
                  <div className="field passenger-age">
                    <label className="field-label" htmlFor={`p-${i}-age`}>Age<span className="required">*</span></label>
                    <input id={`p-${i}-age`} className="input" inputMode="numeric" maxLength={3} value={p.age} placeholder="Age" onChange={(ev) => setField(`passengers.${i}.age`, ev.target.value.replace(/\D/g, ''))} aria-invalid={Boolean(e(`passengers.${i}.age`))} />
                    {e(`passengers.${i}.age`) && <span className="field-error">{e(`passengers.${i}.age`)}</span>}
                  </div>
                  <div className="field pf-gender">
                    <label className="field-label" htmlFor={`p-${i}-gender`}>Gender<span className="required">*</span></label>
                    <select id={`p-${i}-gender`} className="select" value={p.gender} onChange={(ev) => setField(`passengers.${i}.gender`, ev.target.value)} aria-invalid={Boolean(e(`passengers.${i}.gender`))}>
                      <option value="">Gender</option>
                      {GENDERS.map((g) => <option key={g.code} value={g.code}>{g.label}</option>)}
                    </select>
                    {e(`passengers.${i}.gender`) && <span className="field-error">{e(`passengers.${i}.gender`)}</span>}
                  </div>
                  <div className="field pf-nationality">
                    <label className="field-label" htmlFor={`p-${i}-nationality`}>Nationality</label>
                    <select id={`p-${i}-nationality`} className="select" value={p.nationality} onChange={(ev) => setField(`passengers.${i}.nationality`, ev.target.value)}>
                      <option value="India">India</option>
                      <option value="Nepal">Nepal</option>
                      <option value="Bhutan">Bhutan</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div className="field pf-berth">
                    <label className="field-label" htmlFor={`p-${i}-berth`}>{classInfo?.sleeper ? 'Berth Preference' : 'Seat Preference'}</label>
                    <select id={`p-${i}-berth`} className="select" value={p.berthPreference} onChange={(ev) => setField(`passengers.${i}.berthPreference`, ev.target.value)} aria-invalid={Boolean(e(`passengers.${i}.berthPreference`))}>
                      <option value="">No Preference</option>
                      {classInfo?.berthPreferences.map((code) => (
                        <option key={code} value={code}>{meta.berthTypes[code] ?? code}</option>
                      ))}
                    </select>
                  </div>
                  {catering && (
                    <div className="field pf-food">
                      <label className="field-label" htmlFor={`p-${i}-food`}>Food Choice<span className="required">*</span></label>
                      <select id={`p-${i}-food`} className="select" value={p.foodChoice} onChange={(ev) => setField(`passengers.${i}.foodChoice`, ev.target.value)} aria-invalid={Boolean(e(`passengers.${i}.foodChoice`))}>
                        <option value="">Food Choice</option>
                        {meta.foodChoices.map((f) => <option key={f.code} value={f.code}>{f.label}</option>)}
                      </select>
                      {e(`passengers.${i}.foodChoice`) && <span className="field-error">{e(`passengers.${i}.foodChoice`)}</span>}
                    </div>
                  )}
                  <button type="button" className="icon-button remove-row" onClick={() => removeRow('passengers', i)} disabled={form.passengers.length === 1} aria-label={`Remove passenger ${i + 1}`} title="Remove passenger">
                    <Trash2 size={18} />
                  </button>
                </fieldset>
              ))}

              <div className="row">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => addPassenger()} disabled={form.passengers.length >= maxPassengers}>
                  <Plus size={16} /> Add Passenger
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setForm((f) => ({ ...f, infants: [...f.infants, emptyInfant()] }))} disabled={form.infants.length >= maxInfants}>
                  <Baby size={16} /> Add Infant Without Berth
                </button>
              </div>

              {form.infants.map((inf, i) => (
                <fieldset key={inf.key} className="passenger-row infant-row">
                  <legend className="passenger-index infant"><Baby size={14} aria-hidden="true" /></legend>
                  <div className="field passenger-name">
                    <label className="field-label" htmlFor={`inf-${i}-name`}>Infant Name<span className="required">*</span></label>
                    <input id={`inf-${i}-name`} className="input" maxLength={16} value={inf.name} onChange={(ev) => setField(`infants.${i}.name`, ev.target.value)} aria-invalid={Boolean(e(`infants.${i}.name`))} />
                    {e(`infants.${i}.name`) && <span className="field-error">{e(`infants.${i}.name`)}</span>}
                  </div>
                  <div className="field passenger-age">
                    <label className="field-label" htmlFor={`inf-${i}-age`}>Age (0-4)</label>
                    <select id={`inf-${i}-age`} className="select" value={inf.age} onChange={(ev) => setField(`infants.${i}.age`, ev.target.value)} aria-invalid={Boolean(e(`infants.${i}.age`))}>
                      <option value="">Age</option>
                      {[0, 1, 2, 3, 4].map((a) => <option key={a} value={a}>{a === 0 ? 'Below 1 year' : `${a} year${a > 1 ? 's' : ''}`}</option>)}
                    </select>
                    {e(`infants.${i}.age`) && <span className="field-error">{e(`infants.${i}.age`)}</span>}
                  </div>
                  <div className="field pf-gender">
                    <label className="field-label" htmlFor={`inf-${i}-gender`}>Gender</label>
                    <select id={`inf-${i}-gender`} className="select" value={inf.gender} onChange={(ev) => setField(`infants.${i}.gender`, ev.target.value)} aria-invalid={Boolean(e(`infants.${i}.gender`))}>
                      <option value="">Gender</option>
                      {GENDERS.map((g) => <option key={g.code} value={g.code}>{g.label}</option>)}
                    </select>
                    {e(`infants.${i}.gender`) && <span className="field-error">{e(`infants.${i}.gender`)}</span>}
                  </div>
                  <button type="button" className="icon-button remove-row" onClick={() => removeRow('infants', i)} aria-label={`Remove infant ${i + 1}`}>
                    <Trash2 size={18} />
                  </button>
                </fieldset>
              ))}
              <p className="small muted">
                <Info size={14} aria-hidden="true" /> Children below 5 years travel free without a berth. Senior citizens are allotted lower berths when available.
              </p>
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Contact Details</h2>
            </div>
            <div className="card-body form-grid">
              <div className="field">
                <label className="field-label" htmlFor="contact-mobile">Mobile Number<span className="required">*</span></label>
                <div className="input-prefix">
                  <span>+91</span>
                  <input id="contact-mobile" className="input" inputMode="numeric" maxLength={10} value={form.contact.mobile} onChange={(ev) => setField('contact.mobile', ev.target.value.replace(/\D/g, ''))} aria-invalid={Boolean(e('contact.mobile'))} />
                </div>
                {e('contact.mobile') && <span className="field-error">{e('contact.mobile')}</span>}
              </div>
              <div className="field">
                <label className="field-label" htmlFor="contact-email">Email<span className="required">*</span></label>
                <input id="contact-email" type="email" className="input" value={form.contact.email} onChange={(ev) => setField('contact.email', ev.target.value)} aria-invalid={Boolean(e('contact.email'))} />
                {e('contact.email') && <span className="field-error">{e('contact.email')}</span>}
              </div>
              <p className="small muted form-grid-full">Your ticket and booking updates will be sent to this mobile number and email.</p>
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Other Preferences</h2>
            </div>
            <div className="card-body stack">
              <label className="check">
                <input type="checkbox" checked={form.preferences.autoUpgrade} onChange={(ev) => setField('preferences.autoUpgrade', ev.target.checked)} />
                Consider for Auto Upgradation.
              </label>
              <label className="check">
                <input type="checkbox" checked={form.preferences.confirmBerthsOnly} onChange={(ev) => setField('preferences.confirmBerthsOnly', ev.target.checked)} />
                Book only if confirm berths are allotted.
              </label>
              {classInfo?.sleeper && (
                <label className="check">
                  <input type="checkbox" checked={form.preferences.lowerBerthOnly} onChange={(ev) => setField('preferences.lowerBerthOnly', ev.target.checked)} />
                  Book only if at least 1 lower berth is allotted.
                </label>
              )}
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Travel Insurance</h2>
            </div>
            <div className="card-body stack" role="radiogroup" aria-labelledby="insurance-label">
              <p id="insurance-label" className="small">Do you want to take Travel Insurance (₹0.45/person, incl. GST)?</p>
              <label className="check">
                <input type="radio" name="insurance" checked={form.travelInsurance === true} onChange={() => setField('travelInsurance', true)} />
                Yes, and I accept the terms &amp; conditions
              </label>
              <label className="check">
                <input type="radio" name="insurance" checked={form.travelInsurance === false} onChange={() => setField('travelInsurance', false)} />
                No, I don&apos;t want travel insurance
              </label>
              {e('travelInsurance') && <span className="field-error">{e('travelInsurance')}</span>}
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Payment Mode</h2>
            </div>
            <div className="card-body stack" role="radiogroup" aria-label="Payment mode">
              <label className="check">
                <input type="radio" name="paymode" checked={form.paymentMethod !== 'UPI'} onChange={() => setField('paymentMethod', 'CARD')} />
                Pay through Credit &amp; Debit Cards / Net Banking / Wallets / Others
              </label>
              <label className="check">
                <input type="radio" name="paymode" checked={form.paymentMethod === 'UPI'} onChange={() => setField('paymentMethod', 'UPI')} />
                <span>
                  Pay through BHIM/UPI <span className="badge badge-green">Lower convenience fee</span>
                </span>
              </label>
            </div>
          </section>

          <div className="booking-actions">
            <button type="button" className="btn btn-outline" onClick={() => navigate(-1)}>
              Back
            </button>
            <button type="submit" className="btn btn-primary btn-lg" disabled={submitting}>
              Continue
            </button>
          </div>
        </div>

        <div className="booking-side">
          <FareSummary fare={draft.form === form && draft.quote ? draft.quote.fare : estimate} estimated={!(draft.form === form && draft.quote)} />
        </div>
      </form>
    </div>
  );
}
