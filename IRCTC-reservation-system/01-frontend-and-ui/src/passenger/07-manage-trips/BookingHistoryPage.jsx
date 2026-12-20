import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Search, Ticket } from 'lucide-react';
import { bookingsApi } from '../../shared/api/services';
import { Alert, BookingStatusBadge, EmptyState, LoadingBlock, PassengerStatus } from '../../shared/ui/Feedback';
import CancelTicketModal from './CancelTicketModal';
import { useDocumentTitle } from '../../shared/hooks/common';
import { useApi } from '../../shared/hooks/useApi';
import { formatCurrency, formatDate, formatDateTime } from '../../shared/utils/format';

const ACTIVE = ['BOOKED', 'PARTIALLY_CANCELLED'];
const TABS = [
  { id: 'upcoming', label: 'Upcoming Journeys', match: (b) => ACTIVE.includes(b.status) && b.journeyState === 'UPCOMING' },
  { id: 'completed', label: 'Completed Journeys', match: (b) => ACTIVE.includes(b.status) && b.journeyState === 'COMPLETED' },
  { id: 'cancelled', label: 'Cancelled Tickets', match: (b) => b.status === 'CANCELLED' },
  { id: 'failed', label: 'Pending / Failed', match: (b) => ['PENDING_PAYMENT', 'PAYMENT_FAILED', 'FAILED', 'EXPIRED'].includes(b.status) },
];

function BookingCard({ booking, onCancel }) {
  const { journey } = booking;
  const payable = ['PENDING_PAYMENT', 'PAYMENT_FAILED'].includes(booking.status);
  return (
    <article className="history-card card">
      <header className="history-card-header">
        <div>
          <h3>
            {booking.train.name} ({booking.train.number})
          </h3>
          <span className="small muted">
            {booking.pnr ? (
              <>PNR <strong className="history-pnr">{booking.pnr}</strong> · </>
            ) : null}
            Transaction ID {booking.transactionId} · Booked {formatDateTime(booking.bookedAt ?? booking.createdAt)}
          </span>
        </div>
        <BookingStatusBadge status={booking.status} label={booking.statusLabel} />
      </header>

      <div className="history-card-body">
        <div className="history-route">
          <div>
            <strong>{journey.departureTime}</strong>
            <span>{journey.from.name} ({journey.from.code})</span>
            <span className="muted small">{formatDate(journey.departureDate, 'long')}</span>
          </div>
          <ArrowRight size={20} className="muted" aria-hidden="true" />
          <div>
            <strong>{journey.arrivalTime}</strong>
            <span>{journey.to.name} ({journey.to.code})</span>
            <span className="muted small">{formatDate(journey.arrivalDate, 'long')}</span>
          </div>
        </div>
        <dl className="history-meta">
          <div><dt>Class</dt><dd>{booking.classCode}</dd></div>
          <div><dt>Quota</dt><dd>{booking.quota}</dd></div>
          <div><dt>Passengers</dt><dd>{booking.passengers.length}</dd></div>
          <div><dt>Amount</dt><dd>{formatCurrency(booking.fare.totalAmount, { decimals: true })}</dd></div>
        </dl>
      </div>

      {booking.pnr && (
        <ul className="history-passengers">
          {booking.passengers.map((p) => (
            <li key={p.no}>
              <span>{p.no}. {p.name}</span>
              <PassengerStatus status={p.currentStatus} />
            </li>
          ))}
        </ul>
      )}
      {booking.failureReason && booking.status !== 'CANCELLED' && <p className="small history-failure">{booking.failureReason}</p>}
      {booking.refundTotal > 0 && (
        <p className="small tone-available">Refund processed: {formatCurrency(booking.refundTotal, { decimals: true })}</p>
      )}

      <footer className="history-card-actions">
        {booking.pnr && (
          <Link className="btn btn-secondary btn-sm" to={`/my-account/bookings/${booking.pnr}`}>
            View Ticket
          </Link>
        )}
        {booking.pnr && (
          <Link className="btn btn-outline btn-sm" to={`/pnr-status?pnr=${booking.pnr}`}>
            PNR Status
          </Link>
        )}
        {booking.canCancel && (
          <button type="button" className="btn btn-danger btn-sm" onClick={() => onCancel(booking)}>
            Cancel Ticket
          </button>
        )}
        {payable && (
          <Link className="btn btn-primary btn-sm" to={`/booking/payment/${booking.id}`}>
            Complete Payment
          </Link>
        )}
      </footer>
    </article>
  );
}

export default function BookingHistoryPage() {
  useDocumentTitle('My Bookings');
  const [params, setParams] = useSearchParams();
  const tabId = TABS.some((t) => t.id === params.get('tab')) ? params.get('tab') : 'upcoming';
  const [query, setQuery] = useState('');
  const [cancelling, setCancelling] = useState(null);
  const { data, error, loading, reload, setData } = useApi(() => bookingsApi.list(), []);

  const bookings = useMemo(() => data?.bookings ?? [], [data]);
  const counts = Object.fromEntries(TABS.map((t) => [t.id, bookings.filter(t.match).length]));
  const tab = TABS.find((t) => t.id === tabId);
  const q = query.trim().toUpperCase();
  const visible = bookings
    .filter(tab.match)
    .filter((b) => !q || [b.pnr, b.train.number, b.train.name, b.journey.from.code, b.journey.to.code, b.journey.from.name, b.journey.to.name].some((v) => v?.toUpperCase().includes(q)));

  return (
    <div className="stack">
      <div className="account-heading">
        <div>
          <h1 className="page-title">My Transactions</h1>
          <p className="page-subtitle">Booked Ticket History — view, print or cancel your e-tickets.</p>
        </div>
        <div className="input-group history-search">
          <Search size={17} className="input-icon" aria-hidden="true" />
          <input className="input" placeholder="Search PNR, train or station" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search bookings" />
        </div>
      </div>

      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" className="tab" aria-selected={t.id === tabId} onClick={() => setParams({ tab: t.id })}>
            {t.label}
            <span className="count">{counts[t.id]}</span>
          </button>
        ))}
      </div>

      {loading && !data && <LoadingBlock label="Loading your bookings..." />}
      {error && <Alert tone="error" onRetry={reload}>{error.message}</Alert>}
      {data && visible.length === 0 && (
        <div className="card">
          <EmptyState icon={Ticket} title={q ? 'No bookings match your search' : `No ${tab.label.toLowerCase()}`} action={<Link to="/" className="btn btn-primary">Book a Ticket</Link>}>
            {tab.id === 'upcoming' ? 'Tickets you book will appear here.' : null}
          </EmptyState>
        </div>
      )}
      {visible.map((booking) => (
        <BookingCard key={booking.id} booking={booking} onCancel={setCancelling} />
      ))}

      {cancelling && (
        <CancelTicketModal
          booking={cancelling}
          onClose={() => setCancelling(null)}
          onCancelled={(updated) => {
            setData((d) => ({ bookings: d.bookings.map((b) => (b.id === updated.id ? updated : b)) }));
            setCancelling(null);
          }}
        />
      )}
    </div>
  );
}
