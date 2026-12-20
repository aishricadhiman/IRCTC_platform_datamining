import { Fragment, useEffect, useId, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Check, Crosshair, MapPinned, Search, TrainFront, TriangleAlert } from 'lucide-react';
import { trainsApi } from '../../shared/api/services';
import { useDebounce, useDocumentTitle, useNow } from '../../shared/hooks/common';
import { useApi } from '../../shared/hooks/useApi';
import LiveBadge from '../../shared/live/LiveBadge';
import { serverNow } from '../../shared/live/liveClient';
import { useLiveNotices, useLiveStatus } from '../../shared/live/useLive';
import { Alert, EmptyState, LoadingBlock } from '../../shared/ui/Feedback';
import { addDays, formatDate, todayIst } from '../../shared/utils/format';
import { countdown, delayText, delayTone, istClock, istDate, positionAt } from './runningStatus';

const REFRESH_MS = 60_000;

function runLabel(runDate) {
  const today = todayIst();
  const word = runDate === today ? 'Today' : runDate === addDays(today, -1) ? 'Yesterday' : runDate === addDays(today, 1) ? 'Tomorrow' : null;
  return word ? `${word} · ${formatDate(runDate, 'dayMonth')}` : formatDate(runDate);
}

function DelayChip({ minutes }) {
  if (minutes == null) return null;
  return <span className={`rs-delay rs-delay-${delayTone(minutes)}`}>{minutes <= 0 ? 'On time' : `+${minutes} min`}</span>;
}

// Scheduled time, and the expected one underneath when it differs.
function TimeCell({ label, scheduled, expected, done }) {
  if (scheduled == null) return <div className="rs-time is-empty">{label === 'Arr' ? 'Source' : 'Destination'}</div>;
  const late = expected - scheduled >= 60_000;
  return (
    <div className="rs-time">
      <span className="rs-time-label">{label}</span>
      <span className={late ? 'rs-time-scheduled is-struck' : 'rs-time-scheduled'}>{istClock(scheduled)}</span>
      {late && <span className={`rs-time-expected${done ? ' is-done' : ''}`}>{istClock(expected)}</span>}
    </div>
  );
}

function headline(run, position, now) {
  const { stops } = run;
  const here = stops[position.index];
  const next = stops[position.index + 1];
  switch (position.state) {
    case 'CANCELLED':
      return { tone: 'bad', title: 'Cancelled', text: run.remarks || 'This run has been cancelled by the railway.' };
    case 'NOT_STARTED':
      return {
        tone: 'idle',
        title: 'Not started yet',
        text: `Departs ${here.name} at ${istClock(here.expectedDeparture)} on ${formatDate(istDate(here.expectedDeparture))} · in ${countdown(here.expectedDeparture - now)}`,
      };
    case 'AT_STATION':
      return {
        tone: delayTone(position.delay),
        title: `At ${here.name} (${here.code})`,
        text: `Platform ${here.platform} · departs ${istClock(here.expectedDeparture)}, in ${countdown(here.expectedDeparture - now)}`,
      };
    case 'RUNNING':
      return {
        tone: delayTone(position.delay),
        title: `Running between ${here.code} and ${next.code}`,
        text: `Next: ${next.name} at ${istClock(next.expectedArrival)} · in ${countdown(next.expectedArrival - now)}`,
      };
    default:
      return {
        tone: delayTone(position.delay),
        title: `Reached ${here.name}`,
        text: `Arrived at ${istClock(here.expectedArrival)} on ${formatDate(istDate(here.expectedArrival))}`,
      };
  }
}

function Timeline({ run, position, followRef }) {
  const { stops } = run;
  const passedUpTo = position.state === 'ARRIVED' ? stops.length : position.state === 'NOT_STARTED' || position.state === 'CANCELLED' ? 0 : position.index + (position.state === 'RUNNING' ? 1 : 0);

  return (
    <ol className="rs-timeline">
      {stops.map((stop, i) => {
        const passed = i < passedUpTo;
        const current = position.state === 'AT_STATION' && position.index === i;
        const next = position.state === 'RUNNING' ? i === position.index + 1 : position.state === 'NOT_STARTED' && i === 0;
        const segmentRunning = position.state === 'RUNNING' && position.index === i;
        const segmentPassed = i < position.index || position.state === 'ARRIVED';
        const delay = stop.arrivalDelay ?? stop.departureDelay;
        return (
          <Fragment key={stop.code}>
            <li
              className={['rs-stop', passed && 'is-passed', current && 'is-current', next && 'is-next'].filter(Boolean).join(' ')}
              ref={current ? followRef : undefined}
            >
              <span className="rs-rail" aria-hidden="true">
                <span className="rs-dot">{current ? <TrainFront size={14} /> : passed ? <Check size={11} strokeWidth={3.5} /> : null}</span>
              </span>
              <div className="rs-stop-main">
                <strong className="rs-station">{stop.name}</strong>
                <span className="rs-station-meta">
                  {stop.code} · Day {stop.day} · PF {stop.platform}
                  {stop.haltMinutes ? ` · ${stop.haltMinutes} min halt` : ''}
                </span>
              </div>
              <TimeCell label="Arr" scheduled={stop.scheduledArrival} expected={stop.expectedArrival} done={passed || current} />
              <TimeCell label="Dep" scheduled={stop.scheduledDeparture} expected={stop.expectedDeparture} done={passed} />
              <div className="rs-stop-delay">
                <DelayChip minutes={delay} />
                <span className="rs-km">{stop.distance} km</span>
              </div>
            </li>
            {i < stops.length - 1 && (
              <li className={`rs-segment${segmentPassed ? ' is-passed' : ''}${segmentRunning ? ' is-running' : ''}`} aria-hidden={!segmentRunning}>
                <span className="rs-rail">
                  <span className="rs-line">
                    <span className="rs-line-fill" style={{ height: `${segmentRunning ? position.fraction * 100 : segmentPassed ? 100 : 0}%` }} />
                  </span>
                  {segmentRunning && (
                    <span className="rs-train" style={{ top: `${position.fraction * 100}%` }} ref={followRef}>
                      <TrainFront size={15} aria-hidden="true" />
                    </span>
                  )}
                </span>
                <span className="rs-segment-info">
                  {stops[i + 1].distance - stop.distance} km
                  {segmentRunning && (
                    <strong>
                      {' '}
                      · Train is here{position.speedKmph ? `, about ${position.speedKmph} km/h` : ''}
                    </strong>
                  )}
                </span>
              </li>
            )}
          </Fragment>
        );
      })}
    </ol>
  );
}

function RunningNow({ onPick }) {
  const { data } = useApi((signal) => trainsApi.runningNow(signal), []);
  const trains = data?.trains ?? [];
  if (!trains.length) return null;
  return (
    <div className="rs-running-now">
      <span className="rs-running-now-label">On the move right now:</span>
      {trains.map((t) => (
        <button key={t.trainNumber} type="button" className="rs-chip" onClick={() => onPick(t.trainNumber)} title={`${t.source.name} → ${t.destination.name}`}>
          <strong>{t.trainNumber}</strong> {t.trainName}
          <span className={`rs-chip-delay rs-delay-${delayTone(t.delayMinutes)}`}>{delayText(t.delayMinutes)}</span>
        </button>
      ))}
    </div>
  );
}

export default function RunningStatusPage() {
  useDocumentTitle('Track Your Train');
  const listId = useId();
  const [params, setParams] = useSearchParams();
  const trainNumber = params.get('train') ?? '';
  const date = params.get('date') ?? '';
  const valid = /^\d{5}$/.test(trainNumber);
  const [text, setText] = useState(trainNumber);
  const [open, setOpen] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const query = useDebounce(text, 200);
  const followRef = useRef(null);

  const run = useApi((signal) => trainsApi.runningStatus(trainNumber, date || undefined, signal), [trainNumber, date], { enabled: valid });
  const liveStatus = useLiveStatus();
  useNow(1000); // the train moves and the countdowns tick every second

  useEffect(() => setText(trainNumber), [trainNumber]);

  useEffect(() => {
    if (!open || query.trim().length < 2) {
      setSuggestions([]);
      return undefined;
    }
    const controller = new AbortController();
    trainsApi
      .find(query.trim(), controller.signal)
      .then(({ trains }) => setSuggestions(trains))
      .catch(() => {});
    return () => controller.abort();
  }, [query, open]);

  // Refetch quietly: every minute, and at once if staff change the train.
  const refresh = () => {
    if (!valid) return;
    trainsApi
      .runningStatus(trainNumber, date || undefined)
      .then((fresh) => run.setData(fresh))
      .catch(() => {});
  };
  useEffect(() => {
    if (!valid) return undefined;
    const timer = setInterval(refresh, REFRESH_MS);
    return () => clearInterval(timer);
  }, [valid, trainNumber, date]); // eslint-disable-line react-hooks/exhaustive-deps
  useLiveNotices((notice) => {
    if ((notice.type === 'train' && notice.trainNumber === trainNumber) || notice.type === 'resync') refresh();
  });

  const choose = (number, runDate) => {
    setOpen(false);
    setText(number);
    setParams(runDate ? { train: number, date: runDate } : { train: number });
  };

  const submit = (event) => {
    event.preventDefault();
    const match = text.match(/\d{5}/);
    if (match) choose(match[0]);
    else if (suggestions[0]) choose(suggestions[0].trainNumber);
  };

  const data = run.data;
  const clock = serverNow();
  const position = data ? (data.trainStatus === 'CANCELLED' ? { state: 'CANCELLED', index: 0, delay: null } : positionAt(data.stops, clock)) : null;
  const head = data && headline(data, position, clock);
  const covered = position?.distance ?? (position?.state === 'ARRIVED' ? data.totalDistance : 0);
  // 100% only once it has arrived; a train 2 km out is at 99%.
  const progressPct = !data ? 0 : position.state === 'ARRIVED' ? 100 : Math.min(99, Math.floor((covered / (data.totalDistance || 1)) * 100));

  const follow = () => followRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });

  return (
    <div className="container page">
      <div className="page-header">
        <MapPinned size={32} aria-hidden="true" />
        <div>
          <h1 className="page-title">Track Your Train</h1>
          <p className="page-subtitle">Where the train is now, the next station and how late it is — updated every second.</p>
        </div>
      </div>

      <form className="card card-body schedule-form" onSubmit={submit} noValidate>
        <div className="field combobox">
          <label className="field-label" htmlFor="running-train">Train Number / Name</label>
          <div className="input-group">
            <Search size={18} className="input-icon" aria-hidden="true" />
            <input
              id="running-train"
              className="input"
              placeholder="e.g. 12951 or RAJDHANI"
              value={text}
              autoComplete="off"
              role="combobox"
              aria-expanded={open && suggestions.length > 0}
              aria-controls={listId}
              onFocus={() => setOpen(true)}
              onBlur={() => setOpen(false)}
              onChange={(e) => {
                setText(e.target.value);
                setOpen(true);
              }}
            />
          </div>
          {open && suggestions.length > 0 && (
            <ul className="combobox-list" id={listId} role="listbox" onMouseDown={(e) => e.preventDefault()}>
              {suggestions.map((t) => (
                <li key={t.trainNumber} role="option" aria-selected="false" className="combobox-option" onClick={() => choose(t.trainNumber)}>
                  <span className="option-main">
                    {t.trainNumber} - {t.trainName}
                  </span>
                  <span className="option-sub">
                    {t.source.name} → {t.destination.name} · {t.trainTypeLabel}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <button type="submit" className="btn btn-primary">
          Track Train
        </button>
      </form>

      <RunningNow onPick={(number) => choose(number)} />

      {!valid && (
        <div className="card">
          <EmptyState icon={MapPinned} title="Pick a train to track">
            Type a train number or name above, or choose one of the trains on the move right now.
          </EmptyState>
        </div>
      )}
      {valid && run.loading && !data && <LoadingBlock label="Locating the train..." />}
      {run.error && !data && <Alert tone="error" onRetry={run.reload}>{run.error.message}</Alert>}

      {data && position && (
        <section className="card rs-card" aria-label={`Running status of ${data.trainNumber}`}>
          <header className="rs-head">
            <div className="rs-head-title">
              <h2>
                {data.trainName} ({data.trainNumber})
              </h2>
              <span>
                {data.source.name} → {data.destination.name} · {data.trainTypeLabel}
              </span>
            </div>
            {liveStatus === 'live' && <LiveBadge status={liveStatus} label="Live" className="rs-live" />}
          </header>

          {data.runs.length > 1 && (
            <div className="rs-runs" role="tablist" aria-label="Journey start date">
              <span className="rs-runs-label">Started on</span>
              {data.runs.map((r) => (
                <button
                  key={r.runDate}
                  type="button"
                  role="tab"
                  aria-selected={r.runDate === data.runDate}
                  className={`rs-run${r.runDate === data.runDate ? ' is-active' : ''}`}
                  onClick={() => choose(data.trainNumber, r.runDate)}
                >
                  {runLabel(r.runDate)}
                </button>
              ))}
            </div>
          )}

          {data.trainStatus === 'DIVERTED' && (
            <p className="train-status-banner is-diverted">
              <TriangleAlert size={16} aria-hidden="true" /> Running on a diverted route.{data.remarks ? ` ${data.remarks}` : ''}
            </p>
          )}

          <div className={`rs-status rs-status-${head.tone}`}>
            <div>
              <strong className="rs-status-title">{head.title}</strong>
              <span className="rs-status-text">{head.text}</span>
            </div>
            {position.state !== 'CANCELLED' && position.state !== 'NOT_STARTED' && (
              <span className={`rs-status-delay rs-delay-${delayTone(position.delay)}`}>{delayText(position.delay)}</span>
            )}
          </div>

          {position.state !== 'CANCELLED' && (
            <div className="rs-progress">
              <div className="rs-progress-bar" role="progressbar" aria-valuenow={progressPct} aria-valuemin={0} aria-valuemax={100} aria-label="Journey covered">
                <span className="rs-progress-fill" style={{ width: `${progressPct}%` }} />
                <span className="rs-progress-train" style={{ left: `${progressPct}%` }}>
                  <TrainFront size={16} aria-hidden="true" />
                </span>
              </div>
              <div className="rs-progress-legend">
                <span>{data.source.code}</span>
                <span>
                  {covered} of {data.totalDistance} km · {progressPct}%
                </span>
                <span>{data.destination.code}</span>
              </div>
            </div>
          )}

          <div className="rs-toolbar">
            {['RUNNING', 'AT_STATION'].includes(position.state) && (
              <button type="button" className="btn btn-outline btn-sm" onClick={follow}>
                <Crosshair size={15} aria-hidden="true" /> Find the train
              </button>
            )}
            <Link className="btn btn-outline btn-sm" to={`/train-schedule?train=${data.trainNumber}`}>
              Full schedule
            </Link>
            <span className="rs-updated small muted">Times are IST. Expected times are shown under the timetable when the train is late.</span>
          </div>

          <Timeline run={data} position={position} followRef={followRef} />

          <p className="rs-note small muted">
            Simulated from the timetable with a seeded delay model, so the demo always has trains on the move. It is not data from NTES; check
            NTES for the actual position before you travel.
          </p>
        </section>
      )}
    </div>
  );
}
