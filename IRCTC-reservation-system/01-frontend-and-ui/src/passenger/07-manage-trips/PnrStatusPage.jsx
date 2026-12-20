import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, ClipboardList, MapPinned, Search } from 'lucide-react';
import { pnrApi } from '../../shared/api/services';
import { useToast } from '../../shared/context/ToastContext';
import LiveBadge from '../../shared/live/LiveBadge';
import { useLiveNotices, useLiveStatus } from '../../shared/live/useLive';
import { Alert, BookingStatusBadge, LoadingBlock, PassengerStatus } from '../../shared/ui/Feedback';
import { useDocumentTitle } from '../../shared/hooks/common';
import { availabilityTone, formatCurrency, formatDate, formatDuration } from '../../shared/utils/format';
import { patterns } from '../../shared/utils/validators';

// Labels like "CNF/B1/33/LOWER" or "GNWL/12" → a tone for colouring.
function statusFromLabel(label) {
  const head = label.split('/')[0];
  const status = head.endsWith('WL') ? 'WL' : head;
  return { status, label, tone: availabilityTone(status) };
}

export default function PnrStatusPage() {
  useDocumentTitle('PNR Enquiry');
  const [params, setParams] = useSearchParams();
  const [pnr, setPnr] = useState(params.get('pnr') ?? '');
  const [inputError, setInputError] = useState('');
  const [state, setState] = useState({ loading: false, error: null, data: null });
  const [changed, setChanged] = useState(() => new Set());
  const toast = useToast();
  const shown = useRef(null);
  shown.current = state.data;

  const lookup = async (value) => {
    setState({ loading: true, error: null, data: null });
    try {
      setState({ loading: false, error: null, data: await pnrApi.status(value) });
    } catch (error) {
      setState({ loading: false, error, data: null });
    }
  };

  useEffect(() => {
    const fromUrl = params.get('pnr');
    if (fromUrl && patterns.pnr.test(fromUrl)) {
      setPnr(fromUrl);
      lookup(fromUrl);
    }
  }, [params]);

  const submit = (event) => {
    event.preventDefault();
    const value = pnr.trim();
    if (!patterns.pnr.test(value)) {
      setInputError('Please enter a valid 10 digit PNR number');
      return;
    }
    setInputError('');
    if (params.get('pnr') === value) lookup(value);
    else setParams({ pnr: value });
  };

  // While a PNR is on screen, the page watches it: a cancellation, a RAC/WL
  // promotion or a chart being prepared updates the table without a refresh.
  const watched = state.data?.pnr;
  const liveStatus = useLiveStatus(watched);
  const refreshQuietly = async (value) => {
    let fresh;
    try {
      fresh = await pnrApi.status(value);
    } catch {
      return;
    }
    const before = shown.current;
    if (before?.pnr !== value) return; // another PNR was looked up meanwhile
    setState({ loading: false, error: null, data: fresh });
    const moved = fresh.passengers.filter((p) => before.passengers.find((b) => b.no === p.no)?.currentStatus !== p.currentStatus);
    const keys = new Set(moved.map((p) => `passenger-${p.no}`));
    if (before.chartStatus !== fresh.chartStatus) keys.add('chart');
    if (before.ticketStatus !== fresh.ticketStatus) keys.add('ticket');
    if (!keys.size) return;
    setChanged(keys);
    const message = moved.length
      ? `Passenger ${moved[0].no} is now ${moved[0].currentStatus}${moved.length > 1 ? ` (and ${moved.length - 1} more)` : ''}.`
      : `Chart status: ${fresh.chartStatus}.`;
    toast.info(message, { title: `PNR ${value} updated` });
  };
  useLiveNotices(
    (notice) => {
      if ((notice.type === 'pnr' && notice.pnr === watched) || notice.type === 'resync') refreshQuietly(watched);
    },
    { pnr: watched, enabled: Boolean(watched) },
  );
  useEffect(() => {
    if (!changed.size) return undefined;
    const timer = setTimeout(() => setChanged(new Set()), 2600);
    return () => clearTimeout(timer);
  }, [changed]);

  const data = state.data;

  return (
    <div className="container page narrow-page">
      <div className="page-header">
        <ClipboardList size={32} aria-hidden="true" />
        <div>
          <h1 className="page-title">PNR Status Enquiry</h1>
          <p className="page-subtitle">Get the current status of your train ticket — no login required.</p>
        </div>
      </div>

      <form className="card card-body pnr-form" onSubmit={submit} noValidate>
        <div className="field">
          <label className="field-label" htmlFor="pnr-input">PNR Number</label>
          <input
            id="pnr-input"
            className="input pnr-input"
            inputMode="numeric"
            maxLength={10}
            placeholder="Enter 10 digit PNR"
            value={pnr}
            onChange={(e) => setPnr(e.target.value.replace(/\D/g, ''))}
            aria-invalid={Boolean(inputError)}
          />
          {inputError && <span className="field-error">{inputError}</span>}
        </div>
        <button type="submit" className="btn btn-primary" disabled={state.loading}>
          <Search size={18} /> Get Status
        </button>
      </form>

      {state.loading && <LoadingBlock label="Fetching PNR status..." />}
      {state.error && (
        <Alert tone="error" title="PNR not found">
          {state.error.message}
        </Alert>
      )}

      {data && (
        <section className="card pnr-result" aria-label={`Status for PNR ${data.pnr}`}>
          <div className="pnr-result-head">
            <div>
              <span className="muted small">PNR Number</span>
              <strong className="pnr-number">{data.pnr}</strong>
            </div>
            <span className={changed.has('ticket') ? 'is-updated-ring pnr-flash' : undefined}>
              <BookingStatusBadge status={data.ticketStatus === 'Booked' ? 'BOOKED' : data.ticketStatus === 'Cancelled' ? 'CANCELLED' : 'PARTIALLY_CANCELLED'} label={data.ticketStatus} />
            </span>
            <span className={`badge ${data.chartStatus === 'CHART PREPARED' ? 'badge-green' : 'badge-amber'}${changed.has('chart') ? ' is-updated-ring' : ''}`}>
              {data.chartStatus}
            </span>
            {liveStatus === 'live' && <LiveBadge status={liveStatus} label="Live" className="pnr-live" />}
          </div>

          <div className="pnr-journey">
            <div>
              <h2>
                {data.train.name} ({data.train.number})
              </h2>
              <span className="muted small">
                {data.classLabel} · {data.quotaLabel} · {data.journey.distance} km · {formatDuration(data.journey.duration)} hrs
              </span>
            </div>
            <div className="pnr-route">
              <div>
                <strong>{data.journey.departureTime}</strong>
                <span>{data.journey.from.name} ({data.journey.from.code})</span>
                <span className="muted small">{formatDate(data.journey.departureDate, 'long')}</span>
              </div>
              <ArrowRight size={22} className="muted" aria-hidden="true" />
              <div>
                <strong>{data.journey.arrivalTime}</strong>
                <span>{data.journey.to.name} ({data.journey.to.code})</span>
                <span className="muted small">{formatDate(data.journey.arrivalDate, 'long')}</span>
              </div>
            </div>
            <p className="small">
              Boarding Point: <strong>{data.journey.boarding.name} ({data.journey.boarding.code})</strong> · Booking Fare:{' '}
              <strong>{formatCurrency(data.bookingFare)}</strong>
            </p>
            <Link className="pnr-track-link" to={`/train-running-status?train=${data.train.number}${data.journey.runDate ? `&date=${data.journey.runDate}` : ''}`}>
              <MapPinned size={16} aria-hidden="true" /> Track this train live
            </Link>
          </div>

          <div className="table-wrap flush">
            <table className="table">
              <thead>
                <tr>
                  <th>Passenger</th>
                  <th>Booking Status</th>
                  <th>Current Status</th>
                </tr>
              </thead>
              <tbody>
                {data.passengers.map((p) => (
                  <tr key={p.no} className={changed.has(`passenger-${p.no}`) ? 'is-updated' : undefined}>
                    <td>Passenger {p.no}</td>
                    <td><PassengerStatus status={statusFromLabel(p.bookingStatus)} /></td>
                    <td><PassengerStatus status={statusFromLabel(p.currentStatus)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.infants > 0 && <p className="card-body small muted">Infants travelling without berth: {data.infants}</p>}
        </section>
      )}

      <div className="card card-body pnr-help small">
        <strong>Understanding the status</strong>
        <ul>
          <li><span className="tone-available">CNF</span> — Confirmed, with coach and berth number (e.g. CNF/B1/33/LOWER).</li>
          <li><span className="tone-rac">RAC</span> — Reservation Against Cancellation: you can board and share a side berth.</li>
          <li><span className="tone-waitlist">GNWL</span> — General waiting list: journeys from the train's starting station. Best chance of confirmation.</li>
          <li><span className="tone-waitlist">RLWL</span> — Remote location waiting list: journeys from a major station on the way, which has its own share of berths.</li>
          <li><span className="tone-waitlist">PQWL</span> — Pooled quota waiting list: shorter journeys shared by the smaller stations.</li>
          <li><span className="tone-waitlist">RSWL</span> — Road-side waiting list: from a small station to the end of the line. Lowest chance.</li>
          <li><span className="tone-waitlist">TQWL</span> — Tatkal waiting list. Every waiting list improves when confirmed passengers cancel.</li>
          <li><span className="tone-cancelled">CAN</span> — Passenger cancelled.</li>
        </ul>
      </div>
    </div>
  );
}
