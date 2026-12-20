import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Info, RotateCw, TriangleAlert, X } from 'lucide-react';
import { trainsApi } from '../../shared/api/services';
import { useNow } from '../../shared/hooks/common';
import { useChangedKeys, useLiveNotices } from '../../shared/live/useLive';
import { TRAIN_TYPE_COLORS } from '../../shared/utils/constants';
import { formatCurrency, formatDate, formatDuration, predictionText } from '../../shared/utils/format';
import { Alert, AvailabilityText } from '../../shared/ui/Feedback';
import RunsOn from './RunsOn';

function FareBreakup({ fare }) {
  const rows = [
    ['Base Fare', fare.baseFare],
    ['Reservation Charge', fare.reservationCharge],
    ['Superfast Charge', fare.superfastCharge],
    ['Tatkal Charge', fare.tatkalCharge],
    ['Catering Charge', fare.cateringCharge],
    ['GST', fare.gst],
  ].filter(([, value]) => value > 0);
  return (
    <dl className="fare-breakup">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{formatCurrency(value)}</dd>
        </div>
      ))}
      <div className="total">
        <dt>Total Fare (per adult)</dt>
        <dd>{formatCurrency(fare.total)}</dd>
      </div>
    </dl>
  );
}

// "Updated 2 Minutes and 5 Seconds ago", as the portal words it.
function UpdatedAgo({ at, onRefresh }) {
  const now = useNow(1000);
  const seconds = Math.max(0, Math.floor((now - at) / 1000));
  const minutes = Math.floor(seconds / 60);
  const text = minutes ? `${minutes} Minute${minutes === 1 ? '' : 's'} and ${seconds % 60} Seconds ago` : `${seconds} Seconds ago`;
  return (
    <button type="button" className="availability-updated" onClick={onRefresh} title="Refresh availability">
      Updated {text} <RotateCw size={17} strokeWidth={2.6} aria-hidden="true" />
    </button>
  );
}

export default function TrainCard({ train, quota, preferredClass, onBook, onSchedule }) {
  const initialClass = train.classes.includes(preferredClass) ? preferredClass : null;
  const [selectedClass, setSelectedClass] = useState(initialClass);
  const [state, setState] = useState({ loading: false, error: null, data: null, at: 0 });
  const [selectedDate, setSelectedDate] = useState(train.departureDate);
  const [showBreakup, setShowBreakup] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [changedDays, setChangedDays] = useState(() => new Set());
  const silentRefresh = useRef(false);
  const shown = useRef(null);

  // Someone booked or cancelled on this train, or staff changed it: refetch in
  // place, without the skeleton, and highlight the days whose status moved.
  useLiveNotices((notice) => {
    if (!selectedClass) return;
    const thisTrain = notice.trainNumber === train.trainNumber;
    const seats = notice.type === 'seats' && thisTrain && (!notice.classCode || notice.classCode === selectedClass);
    if (seats || (notice.type === 'train' && thisTrain) || notice.type === 'resync') {
      silentRefresh.current = true;
      setRefreshKey((k) => k + 1);
    }
  });

  useEffect(() => {
    if (!selectedClass) return undefined;
    const controller = new AbortController();
    const silent = silentRefresh.current && Boolean(shown.current);
    silentRefresh.current = false;
    if (!silent) setState((s) => ({ ...s, loading: true, error: null }));
    trainsApi
      .availability(
        train.trainNumber,
        { from: train.from.code, to: train.to.code, date: train.departureDate, classCode: selectedClass, quota },
        controller.signal,
      )
      .then((data) => {
        const before = shown.current;
        shown.current = data;
        setState({ loading: false, error: null, data, at: Date.now() });
        if (!data.days.some((d) => d.date === selectedDate)) setSelectedDate(data.days[0]?.date);
        if (silent && before?.classCode === data.classCode) {
          const was = new Map(before.days.map((d) => [d.date, d.availability.label]));
          const moved = data.days.filter((d) => was.get(d.date) !== d.availability.label).map((d) => d.date);
          if (moved.length) setChangedDays(new Set(moved));
        }
      })
      .catch((error) => {
        if (error.name !== 'AbortError' && !silent) setState({ loading: false, error, data: null, at: 0 });
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedClass, quota, refreshKey, train.trainNumber, train.departureDate]);

  useEffect(() => {
    if (!changedDays.size) return undefined;
    const timer = setTimeout(() => setChangedDays(new Set()), 2600);
    return () => clearTimeout(timer);
  }, [changedDays]);

  // The class boxes come from the search, which the results page refreshes live.
  const changedClasses = useChangedKeys(train.classAvailability, (c) => c.classCode, (c) => c.availability.label);
  const cancelled = train.trainStatus === 'CANCELLED';
  const diverted = train.trainStatus === 'DIVERTED';

  const availability = selectedClass && !state.loading ? state.data : null;
  const selectedDay = availability?.days.find((d) => d.date === selectedDate);
  const flag = TRAIN_TYPE_COLORS[train.trainType];

  const book = () => {
    if (!selectedDay || !availability) return;
    onBook({
      train: { ...train, departureDate: selectedDay.date, arrivalDate: selectedDay.arrivalDate, classAvailability: undefined },
      classCode: availability.classCode,
      classLabel: availability.classLabel,
      quota: availability.quota,
      quotaLabel: availability.quotaLabel,
      date: selectedDay.date,
      availability: selectedDay.availability,
      farePerAdult: availability.fare.total,
      fareBreakup: availability.fare,
    });
  };

  return (
    <article className={`train-card${cancelled ? ' is-cancelled' : ''}`} aria-labelledby={`train-${train.trainNumber}`}>
      {flag && <span className="train-flag" style={{ borderTopColor: flag }} title={train.trainTypeLabel} aria-hidden="true" />}
      <header className="train-card-header">
        <h3 id={`train-${train.trainNumber}`}>
          {train.trainName} ({train.trainNumber})
          {(cancelled || diverted) && <span className={`train-status-tag ${cancelled ? 'is-cancelled' : 'is-diverted'}`}>{train.trainStatus}</span>}
        </h3>
        <RunsOn runsOn={train.runsOn} />
        <span className="train-card-links">
          <Link className="train-schedule-link" to={`/train-running-status?train=${train.trainNumber}`}>
            Live Status
          </Link>
          <button type="button" className="train-schedule-link" onClick={() => onSchedule(train)}>
            Train Schedule
          </button>
        </span>
      </header>

      <div className="train-card-body">
        <div className="train-timeline">
          <p className="train-point">
            <strong className="train-time">{train.departureTime}</strong>
            <span className="train-sep" aria-hidden="true"> | </span>
            <span className="train-station" title={train.from.code}>{train.from.name}</span>
            <span className="train-sep" aria-hidden="true"> | </span>
            {formatDate(train.departureDate)}
          </p>
          <p className="train-duration" aria-label={`Duration ${formatDuration(train.duration)} hours`}>
            <span className="train-duration-line" aria-hidden="true" />
            {formatDuration(train.duration)}
            <span className="train-duration-line" aria-hidden="true" />
          </p>
          <p className="train-point end">
            <strong className="train-time">{train.arrivalTime}</strong>
            <span className="train-sep" aria-hidden="true"> | </span>
            <span className="train-station" title={train.to.code}>{train.to.name}</span>
            <span className="train-sep" aria-hidden="true"> | </span>
            {formatDate(train.arrivalDate)}
          </p>
        </div>
        {train.alternateDate && <p className="train-alt-date">Runs on {formatDate(train.departureDate, 'long')} (flexible date)</p>}
        {(cancelled || diverted) && (
          <p className={`train-status-banner ${cancelled ? 'is-cancelled' : 'is-diverted'}`} role="status">
            <TriangleAlert size={16} aria-hidden="true" />
            {cancelled ? 'This train has been cancelled. Booking is closed.' : 'This train is running on a diverted route.'}
            {train.trainRemarks && <span> {train.trainRemarks}</span>}
          </p>
        )}

        {selectedClass ? (
          <div className="availability-panel">
            <div className="class-strip" role="tablist" aria-label="Journey class">
              {train.classAvailability.map((option) => (
                <button
                  key={option.classCode}
                  type="button"
                  role="tab"
                  aria-selected={selectedClass === option.classCode}
                  className={`class-strip-tab ${selectedClass === option.classCode ? 'selected' : ''}`}
                  onClick={() => setSelectedClass(option.classCode)}
                >
                  {option.classLabel}
                </button>
              ))}
              <button type="button" className="class-strip-close" aria-label="Close availability" onClick={() => setSelectedClass(null)}>
                <X size={18} strokeWidth={3.2} />
              </button>
            </div>

            {state.loading && (
              <div className="availability-days" aria-hidden="true">
                {Array.from({ length: 6 }, (_, i) => (
                  <div key={i} className="availability-day skeleton" />
                ))}
              </div>
            )}
            {state.error && (
              <Alert tone="error" onRetry={() => setRefreshKey((k) => k + 1)}>
                {state.error.message}
              </Alert>
            )}
            {availability && (
              <div className="availability-days" role="radiogroup" aria-label="Availability by date">
                {availability.days.map((day) => (
                  <button
                    key={day.date}
                    type="button"
                    role="radio"
                    aria-checked={selectedDate === day.date}
                    className={`availability-day ${selectedDate === day.date ? 'selected' : ''}${changedDays.has(day.date) ? ' is-updated-ring' : ''}`}
                    onClick={() => setSelectedDate(day.date)}
                  >
                    <span className="day-date">{formatDate(day.date)}</span>
                    <AvailabilityText availability={day.availability} className="day-status" />
                    {day.availability.prediction && (
                      <span className="day-prediction" title="Chance of a confirmed berth by chart preparation, from the waitlist forecasting model">
                        {predictionText(day.availability.prediction)}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="class-boxes">
            {train.classAvailability.map((option) => (
              <button
                key={option.classCode}
                type="button"
                className={`class-box${changedClasses.has(option.classCode) ? ' is-updated-ring' : ''}`}
                onClick={() => setSelectedClass(option.classCode)}
              >
                <strong className="class-box-name">{option.classLabel}</strong>
                <AvailabilityText availability={option.availability} className="class-box-status" />
                <span className="class-box-fare">{formatCurrency(option.fare)}</span>
              </button>
            ))}
          </div>
        )}

        <p className="ntes-note">
          Please check{' '}
          <Link to="/services/ntes">NTES website</Link> or <Link to="/services/ntes">NTES app</Link> for actual time before boarding
        </p>

        <div className="train-actions">
          <button type="button" className="btn btn-primary book-now" disabled={!selectedDay?.availability.bookable} onClick={book}>
            Book Now
          </button>
          {availability ? (
            <>
              <span className="train-fare">{formatCurrency(availability.fare.total)}</span>
              <button
                type="button"
                className="fare-info"
                aria-expanded={showBreakup}
                aria-label="Fare breakup"
                title="Fare breakup"
                onClick={() => setShowBreakup((v) => !v)}
              >
                <Info size={20} strokeWidth={2.4} />
              </button>
              <UpdatedAgo at={state.at} onRefresh={() => setRefreshKey((k) => k + 1)} />
            </>
          ) : (
            !selectedClass && (
              <button type="button" className="btn other-dates" onClick={() => setSelectedClass(train.classAvailability[0]?.classCode ?? null)}>
                OTHER DATES
              </button>
            )
          )}
        </div>
        {showBreakup && availability && <FareBreakup fare={availability.fare} />}
        {selectedDay && availability && !selectedDay.availability.bookable && (
          <p className="field-error">Booking is not possible for this date ({selectedDay.availability.label}).</p>
        )}
      </div>
    </article>
  );
}
