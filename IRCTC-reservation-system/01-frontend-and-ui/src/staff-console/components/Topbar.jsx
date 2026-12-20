import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { CalendarDays, Search } from 'lucide-react';
import LiveBadge from '../../shared/live/LiveBadge';
import { useLiveStatus } from '../../shared/live/useLive';
import { DATE_PRESETS, rangeFor, todayIst } from '../consoleUtils';

const TITLES = [
  { match: /^\/console\/?$/, title: 'Overview', subtitle: 'How today is running' },
  { match: /^\/console\/bookings/, title: 'Bookings', subtitle: 'Find a PNR, cancel, refund, resend' },
  { match: /^\/console\/trains\/[^/]+/, title: 'Train detail', subtitle: 'Schedule, inventory and charting' },
  { match: /^\/console\/trains/, title: 'Trains & inventory', subtitle: 'Occupancy for the next seven days' },
  { match: /^\/console\/users/, title: 'Users', subtitle: 'Accounts, lifetime value and access' },
  { match: /^\/console\/payments/, title: 'Payments', subtitle: 'Collections, failures and refunds' },
  { match: /^\/console\/reports/, title: 'Reports', subtitle: 'Revenue and occupancy trends' },
  { match: /^\/console\/announcements/, title: 'Announcements', subtitle: 'The strip passengers see' },
  { match: /^\/console\/audit/, title: 'Audit log', subtitle: 'Every state change, with an actor' },
];

// Which date control the current screen needs: a single day, a range, or none.
function dateModeFor(pathname) {
  if (/^\/console\/?$/.test(pathname)) return 'day';
  if (/^\/console\/(bookings|payments|reports|audit)/.test(pathname)) return 'range';
  return 'none';
}

export default function Topbar({ searchRef }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [term, setTerm] = useState(params.get('q') ?? '');
  const formRef = useRef(null);
  const liveStatus = useLiveStatus();

  const page = TITLES.find((t) => t.match.test(location.pathname)) ?? TITLES[0];
  const mode = dateModeFor(location.pathname);
  const onBookings = location.pathname.startsWith('/console/bookings');

  useEffect(() => {
    setTerm(params.get('q') ?? '');
  }, [location.pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = (event) => {
    event.preventDefault();
    const query = term.trim();
    if (onBookings) {
      setParams((prev) => {
        const next = new URLSearchParams(prev);
        if (query) next.set('q', query);
        else next.delete('q');
        next.delete('page');
        return next;
      });
    } else {
      navigate(query ? `/console/bookings?q=${encodeURIComponent(query)}` : '/console/bookings');
    }
  };

  const setRange = (patch) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      Object.entries(patch).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
      next.delete('page');
      return next;
    });
  };

  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const day = params.get('date') ?? todayIst();
  const activePreset =
    DATE_PRESETS.find((preset) => {
      const r = rangeFor(preset.id);
      return r.from === from && r.to === to;
    })?.id ?? (from || to ? 'custom' : '');

  return (
    <header className="cx-topbar">
      <div className="cx-topbar-title">
        <h1>{page.title}</h1>
        <p>{page.subtitle}</p>
      </div>

      <form className="cx-search" role="search" onSubmit={submit} ref={formRef}>
        <Search size={16} aria-hidden="true" />
        <input
          ref={searchRef}
          type="search"
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          placeholder="Search PNR, booking id, passenger, user, mobile"
          aria-label="Search bookings"
          aria-keyshortcuts="/"
        />
        <kbd aria-hidden="true">/</kbd>
      </form>

      {mode === 'day' && (
        <div className="cx-daterange">
          <CalendarDays size={15} aria-hidden="true" />
          <input
            type="date"
            className="cx-date-input"
            value={day}
            max={todayIst()}
            aria-label="Overview date"
            onChange={(event) => setRange({ date: event.target.value === todayIst() ? '' : event.target.value })}
          />
        </div>
      )}

      {mode === 'range' && (
        <div className="cx-daterange">
          <CalendarDays size={15} aria-hidden="true" />
          <div className="cx-preset-group" role="group" aria-label="Date range presets">
            {DATE_PRESETS.slice(0, 3).map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`cx-preset${activePreset === preset.id ? ' is-active' : ''}`}
                aria-pressed={activePreset === preset.id}
                onClick={() => setRange(rangeFor(preset.id))}
              >
                {preset.label.replace('Last ', '')}
              </button>
            ))}
          </div>
          <input
            type="date"
            className="cx-date-input"
            value={from}
            aria-label="From date"
            onChange={(event) => setRange({ from: event.target.value })}
          />
          <span className="cx-dash" aria-hidden="true">
            –
          </span>
          <input
            type="date"
            className="cx-date-input"
            value={to}
            aria-label="To date"
            onChange={(event) => setRange({ to: event.target.value })}
          />
        </div>
      )}

      <LiveBadge status={liveStatus} className="cx-topbar-live" />
      <span className="cx-env" title="This console is pointed at the development API">
        DEV
      </span>
    </header>
  );
}
