import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { bookingsApi } from '../../shared/api/services';
import FareSummary from './FareSummary';
import JourneySummary from './JourneySummary';
import CaptchaField from '../../shared/ui/CaptchaField';
import { Alert, PageLoader } from '../../shared/ui/Feedback';
import Stepper from './Stepper';
import { useBooking } from './BookingContext';
import { useMeta } from '../../shared/context/MetaContext';
import { useCaptcha, useDocumentTitle } from '../../shared/hooks/common';
import { journeyFromDraft, toBookingPayload } from '../../shared/utils/booking';
import { GENDERS } from '../../shared/utils/constants';

const genderLabel = (code) => GENDERS.find((g) => g.code === code)?.label ?? code;

export default function ReviewJourneyPage() {
  useDocumentTitle('Review Journey');
  const { draft } = useBooking();
  if (!draft) return <Navigate to="/" replace />;
  if (!draft.form || !draft.quote) return <Navigate to="/booking/passengers" replace />;
  return <ReviewJourney draft={draft} />;
}

function ReviewJourney({ draft }) {
  const navigate = useNavigate();
  const meta = useMeta();
  const { updateDraft } = useBooking();
  const captcha = useCaptcha();
  const [captchaError, setCaptchaError] = useState('');
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const { form, quote } = draft;
  const catering = meta.hasCatering(draft.train.trainType);
  const boarding = quote.journey?.boarding;

  const submit = async (event) => {
    event.preventDefault();
    setError(null);
    if (!captcha.text.trim()) {
      setCaptchaError('Please enter the captcha');
      return;
    }
    setCaptchaError('');
    setSubmitting(true);
    try {
      const { booking } = await bookingsApi.create({ ...toBookingPayload(draft), ...captcha.payload });
      updateDraft({ bookingId: booking.id });
      navigate(`/booking/payment/${booking.id}`);
    } catch (err) {
      if (err.code === 'INVALID_CAPTCHA' || err.code === 'CAPTCHA_EXPIRED') setCaptchaError(err.message);
      else setError(err);
      captcha.refresh();
      setSubmitting(false);
    }
  };

  return (
    <div className="container page booking-page">
      {submitting && <PageLoader />}
      <Stepper current={1} />
      <JourneySummary journey={{ ...journeyFromDraft(draft), boarding }} availability={quote.availability} />

      <form className="booking-layout" onSubmit={submit} noValidate>
        <div className="booking-main">
          {error && (
            <Alert tone="error" title="Booking could not be created">
              {error.message}
            </Alert>
          )}
          {quote.availability.type !== 'AVAILABLE' && (
            <Alert tone="warning" title={`Current status: ${quote.availability.label}`}>
              Seats are not confirmed for this class right now. Your ticket will be booked on {quote.availability.type === 'RAC' ? 'RAC (shared berth)' : 'the waiting list'}
              {form.preferences.confirmBerthsOnly ? ' — but you chose to book only if confirmed berths are allotted, so the booking may fail and be refunded.' : '.'}
            </Alert>
          )}

          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Passenger Details</h2>
            </div>
            <div className="table-wrap flush">
              <table className="table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Name</th>
                    <th>Age</th>
                    <th>Gender</th>
                    <th>Nationality</th>
                    <th>Berth Preference</th>
                    {catering && <th>Food Choice</th>}
                    <th className="text-right">Fare</th>
                  </tr>
                </thead>
                <tbody>
                  {form.passengers.map((p, i) => (
                    <tr key={p.key}>
                      <td>{i + 1}</td>
                      <td><strong>{p.name.toUpperCase()}</strong></td>
                      <td>{p.age}</td>
                      <td>{genderLabel(p.gender)}</td>
                      <td>{p.nationality}</td>
                      <td>{p.berthPreference ? meta.berthTypes[p.berthPreference] : 'No Preference'}</td>
                      {catering && <td>{meta.foodLabel(p.foodChoice)}</td>}
                      <td className="text-right">₹{quote.fare.perPassenger?.[i]?.total ?? '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {form.infants.length > 0 && (
              <div className="card-body small">
                <strong>Infants (without berth):</strong>{' '}
                {form.infants.map((inf) => `${inf.name.toUpperCase()} (${inf.age} yr, ${genderLabel(inf.gender)})`).join(', ')}
              </div>
            )}
          </section>

          <section className="card">
            <div className="card-body">
              <dl className="key-value">
                <div>
                  <dt>Mobile</dt>
                  <dd>+91 {form.contact.mobile}</dd>
                </div>
                <div>
                  <dt>Email</dt>
                  <dd>{form.contact.email}</dd>
                </div>
                <div>
                  <dt>Boarding Station</dt>
                  <dd>{boarding ? `${boarding.name} (${boarding.code})` : draft.train.from.name}</dd>
                </div>
                <div>
                  <dt>Travel Insurance</dt>
                  <dd>{form.travelInsurance ? 'Opted' : 'Not opted'}</dd>
                </div>
                <div>
                  <dt>Auto Upgradation</dt>
                  <dd>{form.preferences.autoUpgrade ? 'Yes' : 'No'}</dd>
                </div>
                <div>
                  <dt>Confirm Berths Only</dt>
                  <dd>{form.preferences.confirmBerthsOnly ? 'Yes' : 'No'}</dd>
                </div>
              </dl>
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <ShieldCheck size={20} className="tone-available" aria-hidden="true" />
              <h2 className="card-title">Verify &amp; Continue</h2>
            </div>
            <div className="card-body stack">
              <CaptchaField captcha={captcha} error={captchaError} id="review-captcha" />
              <p className="small muted">
                By continuing you agree that the passenger details are correct. Names and ages cannot be changed after booking.
              </p>
            </div>
          </section>

          <div className="booking-actions">
            <button type="button" className="btn btn-outline" onClick={() => navigate('/booking/passengers')}>
              Back
            </button>
            <button type="submit" className="btn btn-primary btn-lg" disabled={submitting}>
              Continue to Payment
            </button>
          </div>
        </div>

        <div className="booking-side">
          <FareSummary fare={quote.fare} detailed />
        </div>
      </form>
    </div>
  );
}
