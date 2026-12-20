import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, TicketX } from 'lucide-react';
import { adminBookingsApi } from '../../shared/api/adminServices';
import { useApi } from '../../shared/hooks/useApi';
import { useChangedKeys, useLiveNotices } from '../../shared/live/useLive';
import BookingDrawer from '../components/BookingDrawer';
import { EmptyState, ErrorState, TableSkeleton } from '../components/DataStates';
import { FilterBar, SearchFilter, SelectFilter, SummaryStrip } from '../components/Filters';
import Pagination from '../components/Pagination';
import StatusPill, { SeatSplit } from '../components/StatusPill';
import { CLASS_OPTIONS, QUOTA_OPTIONS, compactCurrency, compactNumber, formatCurrency, formatDate, relativeTime } from '../consoleUtils';
import { useQueryFilters } from '../hooks/useQueryFilters';

const STATUSES = ['CONFIRMED', 'PENDING', 'CANCELLED', 'FAILED', 'EXPIRED'];

const DEFAULTS = {
  q: '',
  status: '',
  trainNumber: '',
  classCode: '',
  quota: '',
  from: '',
  to: '',
  page: 1,
  pageSize: 20,
  b: '', // open booking in the drawer — part of the URL so the view is shareable
};

export default function BookingsPage() {
  const { filters, setFilters, reset, activeCount } = useQueryFilters(DEFAULTS);
  const { q, status, trainNumber, classCode, quota, from, to, page, pageSize, b } = filters;

  const { data, loading, error, reload } = useApi(
    (signal) => adminBookingsApi.list({ q, status, trainNumber, classCode, quota, from, to, page, pageSize }, signal),
    [q, status, trainNumber, classCode, quota, from, to, page, pageSize],
  );

  const openBooking = useCallback((booking) => setFilters({ b: booking.pnr ?? booking.id }, { replace: true }), [setFilters]);
  const closeDrawer = useCallback(() => setFilters({ b: '' }, { replace: true }), [setFilters]);

  const items = data?.items ?? [];
  const summary = data?.summary;

  // New bookings and cancellations arrive while the list is open. They wait
  // behind a button rather than shifting rows under the cursor; showing them
  // highlights what moved.
  const [waiting, setWaiting] = useState(0);
  const armed = useRef(false);
  useLiveNotices((notice) => {
    if ((notice.type === 'activity' && notice.kind?.startsWith('booking.')) || notice.type === 'resync') setWaiting((n) => n + 1);
  });
  const showWaiting = () => {
    armed.current = true;
    setWaiting(0);
    reload();
  };
  const changedRows = useChangedKeys(data?.items, (booking) => booking.id, (booking) => `${booking.status}|${booking.cnf}|${booking.rac}|${booking.wl}`, { armed });
  useEffect(() => setWaiting(0), [data]); // any fresh list already includes them

  return (
    <div className="cx-page stack">
      <FilterBar onReset={reset} activeCount={activeCount - (b ? 1 : 0)}>
        <SearchFilter
          value={q}
          onChange={(value) => setFilters({ q: value })}
          placeholder="PNR, booking id, passenger, user, mobile"
          label="Search bookings"
          width={300}
        />
        <SelectFilter label="Status" value={status} onChange={(value) => setFilters({ status: value })} options={STATUSES} allLabel="Any status" />
        <SelectFilter label="Class" value={classCode} onChange={(value) => setFilters({ classCode: value })} options={CLASS_OPTIONS} allLabel="Any" />
        <SelectFilter label="Quota" value={quota} onChange={(value) => setFilters({ quota: value })} options={QUOTA_OPTIONS} allLabel="Any" />
        <label className="cx-inline-field">
          <span className="cx-inline-label">Train</span>
          <input
            className="cx-input cx-input-sm mono"
            value={trainNumber}
            placeholder="12951"
            inputMode="numeric"
            aria-label="Train number"
            onChange={(event) => setFilters({ trainNumber: event.target.value.replace(/\D/g, '').slice(0, 5) })}
          />
        </label>
        {(from || to) && (
          <span className="chip cx-chip-static" title="Journey date range, set in the top bar">
            Journey {from ? formatDate(from, 'dayMonth') : '…'} – {to ? formatDate(to, 'dayMonth') : '…'}
          </span>
        )}
      </FilterBar>

      {summary && (
        <SummaryStrip
          items={[
            { label: 'Bookings in filter', value: compactNumber(summary.bookings) },
            { label: 'Passengers', value: compactNumber(summary.passengers) },
            { label: 'Collected', value: compactCurrency(summary.amount) },
            { label: 'Cancelled', value: compactNumber(summary.cancelled), tone: summary.cancelled ? 'warn' : undefined },
          ]}
        />
      )}

      <section className="cx-table-card">
        {waiting > 0 && (
          <button type="button" className="cx-live-pill" onClick={showWaiting}>
            <span className="live-dot" aria-hidden="true" />
            {waiting} new update{waiting === 1 ? '' : 's'} · Show
            <RefreshCw size={14} aria-hidden="true" />
          </button>
        )}
        {loading && !data && <TableSkeleton rows={10} columns={9} />}
        {error && <ErrorState error={error} onRetry={reload} title="Could not load bookings" />}
        {!error && data && items.length === 0 && (
          <EmptyState
            icon={TicketX}
            title="No bookings match these filters"
            hint="Try a wider date range, clear the status filter, or search by PNR."
            action={
              activeCount > 0 ? (
                <button type="button" className="btn btn-outline btn-sm" onClick={reset}>
                  Clear all filters
                </button>
              ) : null
            }
          />
        )}
        {!error && items.length > 0 && (
          <>
            <div className={`cx-table-scroll${loading ? ' is-stale' : ''}`}>
              <table className="table cx-table cx-table-dense">
                <thead>
                  <tr>
                    <th scope="col">PNR</th>
                    <th scope="col">Status</th>
                    <th scope="col">Train</th>
                    <th scope="col">Journey</th>
                    <th scope="col">Class</th>
                    <th scope="col">Seats</th>
                    <th scope="col" className="text-right">Amount</th>
                    <th scope="col">Payment</th>
                    <th scope="col">Booked by</th>
                    <th scope="col">Booked</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((booking) => (
                    <tr
                      key={booking.id}
                      className={`cx-row${(b === booking.pnr || b === booking.id) ? ' is-selected' : ''}${changedRows.has(booking.id) ? ' is-updated' : ''}`}
                      tabIndex={0}
                      aria-label={`Booking ${booking.pnr}`}
                      onClick={() => openBooking(booking)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          openBooking(booking);
                        }
                      }}
                    >
                      <td className="mono">{booking.pnr ?? <span className="muted">no PNR</span>}</td>
                      <td>
                        <StatusPill value={booking.status} />
                      </td>
                      <td>
                        <span className="cx-cell-strong mono">{booking.trainNumber}</span>
                        <span className="cx-cell-sub">{booking.trainName}</span>
                      </td>
                      <td>
                        <span className="cx-cell-strong mono">
                          {booking.from} → {booking.to}
                        </span>
                        <span className="cx-cell-sub">{formatDate(booking.journeyDate)}</span>
                      </td>
                      <td>
                        <span className="cx-cell-strong mono">{booking.classCode}</span>
                        <span className="cx-cell-sub mono">{booking.quota}</span>
                      </td>
                      <td>
                        <SeatSplit cnf={booking.cnf} rac={booking.rac} wl={booking.wl} />
                      </td>
                      <td className="mono text-right">{formatCurrency(booking.amount)}</td>
                      <td>
                        <StatusPill value={booking.paymentStatus} kind="payment" />
                        <span className="cx-cell-sub">{booking.paymentMethod}</span>
                      </td>
                      <td>
                        <span className="cx-cell-strong">{booking.user?.fullName}</span>
                        <span className="cx-cell-sub mono">@{booking.user?.username}</span>
                      </td>
                      <td className="small muted nowrap">{relativeTime(booking.bookedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={data.page}
              pageSize={data.pageSize}
              total={data.total}
              totalPages={data.totalPages}
              onPage={(next) => setFilters({ page: next })}
              onPageSize={(size) => setFilters({ pageSize: size, page: 1 })}
            />
          </>
        )}
      </section>

      <BookingDrawer idOrPnr={b} open={Boolean(b)} onClose={closeDrawer} onChanged={reload} />
    </div>
  );
}
