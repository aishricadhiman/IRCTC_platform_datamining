import { useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, ChevronLeft, ChevronRight, SlidersHorizontal, TrainFront } from 'lucide-react';
import { trainsApi } from '../../shared/api/services';
import { Alert, EmptyState } from '../../shared/ui/Feedback';
import SearchForm from '../01-search/SearchForm';
import FilterPanel from './FilterPanel';
import ScheduleModal from './ScheduleTable';
import TrainCard from './TrainCard';
import { useAuth } from '../03-sign-in/AuthContext';
import { useBooking } from '../04-booking/BookingContext';
import { useMeta } from '../../shared/context/MetaContext';
import { useDocumentTitle } from '../../shared/hooks/common';
import { useApi } from '../../shared/hooks/useApi';
import LiveBadge from '../../shared/live/LiveBadge';
import { useDebouncedCallback, useLiveNotices, useLiveStatus } from '../../shared/live/useLive';
import { TIME_SLOTS } from '../../shared/utils/constants';
import { addDays, formatDate, minutesOfDay, todayIst } from '../../shared/utils/format';

const EMPTY_FILTERS = { classes: [], types: [], departure: [], arrival: [], availableOnly: false };

const inSlots = (time, slots) => {
  if (!slots.length) return true;
  const minutes = minutesOfDay(time);
  return TIME_SLOTS.some((slot) => slots.includes(slot.id) && minutes >= slot.from && minutes < slot.to);
};

function sortTrains(trains, sort) {
  const list = [...trains];
  const cheapest = (t) => Math.min(...t.classAvailability.map((c) => c.fare));
  switch (sort) {
    case 'arrival':
      return list.sort((a, b) => `${a.arrivalDate}${a.arrivalTime}`.localeCompare(`${b.arrivalDate}${b.arrivalTime}`));
    case 'duration':
      return list.sort((a, b) => a.duration - b.duration);
    case 'fare':
      return list.sort((a, b) => cheapest(a) - cheapest(b));
    default:
      return list.sort((a, b) => `${a.departureDate}${a.departureTime}`.localeCompare(`${b.departureDate}${b.departureTime}`));
  }
}

function ResultSkeleton() {
  return (
    <div className="stack" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <div key={i} className="train-card train-card-body">
          <div className="skeleton" style={{ height: 22, width: '40%' }} />
          <div className="skeleton" style={{ height: 28 }} />
          <div className="row">
            {[0, 1, 2].map((j) => (
              <div key={j} className="skeleton" style={{ height: 60, width: 178 }} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function TrainListPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, openLogin } = useAuth();
  const { startBooking } = useBooking();
  const { quotaLabel, rules } = useMeta();

  const search = {
    from: { code: params.get('from') ?? '', name: params.get('fromName') ?? params.get('from') ?? '' },
    to: { code: params.get('to') ?? '', name: params.get('toName') ?? params.get('to') ?? '' },
    date: params.get('date') ?? '',
    classCode: params.get('classCode') ?? 'ALL',
    quota: params.get('quota') ?? 'GN',
    flexible: params.get('flexible') === 'true',
  };
  const validSearch = Boolean(search.from.code && search.to.code && search.date);
  useDocumentTitle(validSearch ? `Trains from ${search.from.name} to ${search.to.name}` : 'Train List');

  const query = { from: search.from.code, to: search.to.code, date: search.date, classCode: search.classCode, quota: search.quota, flexible: search.flexible };
  const { data, error, loading, reload, setData } = useApi(
    (signal) => trainsApi.search(query, signal),
    [params.get('from'), params.get('to'), search.date, search.classCode, search.quota, search.flexible],
    { enabled: validSearch },
  );

  // Seats and train status change while the list is open (other passengers book,
  // staff cancel a train). Refetch quietly so cards keep their open class and
  // scroll position; a result for an older search is dropped.
  const liveStatus = useLiveStatus();
  const searchKey = useRef('');
  searchKey.current = params.toString();
  const refreshQuietly = useDebouncedCallback(() => {
    const key = searchKey.current;
    trainsApi
      .search(query)
      .then((fresh) => {
        if (searchKey.current === key) setData(fresh);
      })
      .catch(() => {
        /* keep what is on screen; the next notice tries again */
      });
  }, 700);
  useLiveNotices((notice) => {
    if (!data || loading) return;
    const listed = data.trains?.some((t) => t.trainNumber === notice.trainNumber);
    if (notice.type === 'resync' || ((notice.type === 'seats' || notice.type === 'train') && listed)) refreshQuietly();
  });

  const [filters, setFilters] = useState(() => ({ ...EMPTY_FILTERS, availableOnly: params.get('availableOnly') === 'true' }));
  const [sort, setSort] = useState('departure');
  const [scheduleTrain, setScheduleTrain] = useState(null);
  const [showFilters, setShowFilters] = useState(false);

  const trains = useMemo(() => data?.trains ?? [], [data]);

  const options = useMemo(() => {
    const classes = new Map();
    const types = new Map();
    trains.forEach((t) => {
      t.classAvailability.forEach((c) => classes.set(c.classCode, { value: c.classCode, label: c.classLabel, count: (classes.get(c.classCode)?.count ?? 0) + 1 }));
      types.set(t.trainType, { value: t.trainType, label: t.trainTypeLabel, count: (types.get(t.trainType)?.count ?? 0) + 1 });
    });
    return { classes: [...classes.values()], types: [...types.values()] };
  }, [trains]);

  const visible = useMemo(() => {
    const filtered = trains.filter((t) => {
      if (filters.classes.length && !t.classAvailability.some((c) => filters.classes.includes(c.classCode))) return false;
      if (filters.types.length && !filters.types.includes(t.trainType)) return false;
      if (!inSlots(t.departureTime, filters.departure) || !inSlots(t.arrivalTime, filters.arrival)) return false;
      if (filters.availableOnly && !t.classAvailability.some((c) => c.availability.type === 'AVAILABLE')) return false;
      return true;
    });
    return sortTrains(filtered, sort);
  }, [trains, filters, sort]);

  const today = todayIst();
  const lastDate = addDays(today, rules.advanceReservationDays);
  const changeDate = (offset) => {
    const next = new URLSearchParams(params);
    next.set('date', addDays(search.date, offset));
    setParams(next);
  };

  const handleBook = (selection) => {
    const proceed = () => {
      startBooking(selection);
      navigate('/booking/passengers');
    };
    if (user) proceed();
    else openLogin({ reason: 'Please login to book your ticket.', onSuccess: proceed });
  };

  const preferredClass = filters.classes.length === 1 ? filters.classes[0] : search.classCode;

  return (
    <div className="train-list-page">
      <div className="modify-search-wrap">
        <div className="container">
          <SearchForm
            key={params.toString()}
            variant="bar"
            initial={{ ...search, availableOnly: filters.availableOnly }}
          />
        </div>
      </div>

      <div className="train-list-body">
        {!validSearch ? (
          <div className="card">
            <EmptyState icon={TrainFront} title="Search for trains">
              Enter source, destination and journey date above to find trains.
            </EmptyState>
          </div>
        ) : (
          <div className="train-list-layout">
            <div className={`filter-column ${showFilters ? 'open' : ''}`}>
              <FilterPanel options={options} filters={filters} onChange={setFilters} onReset={() => setFilters(EMPTY_FILTERS)} />
            </div>

            <section className="results-column" aria-live="polite" aria-busy={loading}>
              <div className="results-header">
                <h1 className="results-title">
                  {loading ? 'Searching trains for ' : `${visible.length} Result${visible.length === 1 ? '' : 's'} for `}
                  <strong className="nowrap">
                    {search.from.name} <ArrowRight size={18} strokeWidth={3} aria-hidden="true" /> {search.to.name}
                  </strong>
                  <span className="results-sep" aria-hidden="true"> | </span>
                  <strong>{formatDate(search.date, 'long')}</strong> For Quota
                  <span className="results-sep" aria-hidden="true"> | </span>
                  {quotaLabel(search.quota)}
                  {search.flexible && ' | Flexible With Date'}
                </h1>
                <div className="results-controls">
                  {liveStatus === 'live' && <LiveBadge status={liveStatus} label="Live seats" className="results-live" />}
                  <label className="sort-control">
                    <span className="visually-hidden">Sort trains by</span>
                    <select className="sort-select" value={sort} onChange={(e) => setSort(e.target.value)}>
                      <option value="departure">Sort By | Departure</option>
                      <option value="arrival">Sort By | Arrival</option>
                      <option value="duration">Sort By | Duration</option>
                      <option value="fare">Sort By | Fare</option>
                    </select>
                  </label>
                  <button type="button" className="btn btn-outline btn-sm filter-toggle" onClick={() => setShowFilters((v) => !v)} aria-expanded={showFilters}>
                    <SlidersHorizontal size={15} /> Filters
                  </button>
                  <div className="day-nav">
                    <button type="button" className="day-nav-button" onClick={() => changeDate(-1)} disabled={search.date <= today}>
                      <ChevronLeft size={18} strokeWidth={3} aria-hidden="true" /> Previous Day
                    </button>
                    <button type="button" className="day-nav-button" onClick={() => changeDate(1)} disabled={search.date >= lastDate}>
                      Next Day <ChevronRight size={18} strokeWidth={3} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>

              {loading && <ResultSkeleton />}
              {error && (
                <Alert tone="error" title="Could not load trains" onRetry={reload}>
                  {error.message}
                </Alert>
              )}
              {!loading && !error && data && visible.length === 0 && (
                <div className="card">
                  <EmptyState
                    icon={TrainFront}
                    title={trains.length ? 'No trains match the selected filters' : 'No trains found for this route'}
                    action={
                      trains.length ? (
                        <button type="button" className="btn btn-outline" onClick={() => setFilters(EMPTY_FILTERS)}>Reset Filters</button>
                      ) : (
                        <button type="button" className="btn btn-outline" onClick={() => changeDate(1)} disabled={search.date >= lastDate}>Try Next Day</button>
                      )
                    }
                  >
                    {trains.length ? 'Try removing some filters to see more trains.' : 'Try a different date, or tick "Flexible With Date" while searching.'}
                  </EmptyState>
                </div>
              )}
              {!loading &&
                visible.map((train) => (
                  <TrainCard
                    key={`${train.trainNumber}-${train.departureDate}-${search.quota}`}
                    train={train}
                    quota={search.quota}
                    preferredClass={preferredClass}
                    onBook={handleBook}
                    onSchedule={setScheduleTrain}
                  />
                ))}
              {!loading && visible.length > 0 && (
                <p className="results-note">
                  Availability shown is for {quotaLabel(search.quota)} quota. AVAILABLE, RAC and waitlisted (WL) tickets can be booked;
                  waitlisted passengers get a berth only when confirmed passengers cancel.
                </p>
              )}
            </section>
          </div>
        )}
      </div>

      {scheduleTrain && (
        <ScheduleModal
          trainNumber={scheduleTrain.trainNumber}
          highlight={[scheduleTrain.from.code, scheduleTrain.to.code]}
          onClose={() => setScheduleTrain(null)}
        />
      )}
    </div>
  );
}
