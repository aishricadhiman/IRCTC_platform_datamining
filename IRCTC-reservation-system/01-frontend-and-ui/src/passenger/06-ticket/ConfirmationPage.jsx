import { Link, Navigate, useParams } from 'react-router-dom';
import { CircleCheck, CircleX, Printer, RotateCcw, Ticket } from 'lucide-react';
import { bookingsApi } from '../../shared/api/services';
import { buildSearchQuery } from '../01-search/SearchForm';
import { Alert, LoadingBlock } from '../../shared/ui/Feedback';
import Stepper from '../04-booking/Stepper';
import TicketView from './TicketView';
import { useDocumentTitle } from '../../shared/hooks/common';
import { useApi } from '../../shared/hooks/useApi';
import { addDays, formatCurrency, todayIst } from '../../shared/utils/format';

export default function ConfirmationPage() {
  const { bookingId } = useParams();
  const { data, error, loading, reload } = useApi(() => bookingsApi.get(bookingId), [bookingId]);
  const booking = data?.booking;
  useDocumentTitle(booking?.pnr ? `Booking Confirmed - PNR ${booking.pnr}` : 'Booking Status');

  if (loading && !booking) return <LoadingBlock label="Fetching your ticket..." />;
  if (error) {
    return (
      <div className="container page">
        <Alert tone="error" title="Could not load booking" onRetry={reload}>{error.message}</Alert>
      </div>
    );
  }
  if (!booking) return null;
  if (booking.status === 'PENDING_PAYMENT' || booking.status === 'PAYMENT_FAILED') {
    return <Navigate to={`/booking/payment/${booking.id}`} replace />;
  }

  const booked = ['BOOKED', 'PARTIALLY_CANCELLED', 'CANCELLED'].includes(booking.status);
  const statuses = booking.passengers.map((p) => p.bookingStatus?.status);
  const waitlisted = statuses.some((s) => s === 'WL');
  const rac = statuses.some((s) => s === 'RAC');

  const returnDate = (() => {
    const candidate = addDays(booking.journey.arrivalDate, 1);
    return candidate < todayIst() ? addDays(todayIst(), 1) : candidate;
  })();
  const returnLink = buildSearchQuery({
    from: booking.journey.to,
    to: booking.journey.from,
    date: returnDate,
    classCode: 'ALL',
    quota: 'GN',
  });

  return (
    <div className="container page booking-page">
      <div className="no-print">
        <Stepper current={booked ? 4 : 3} />
      </div>

      {booked ? (
        <section className={`confirmation-banner ${waitlisted ? 'warning' : ''}`}>
          <CircleCheck size={54} aria-hidden="true" />
          <div>
            <h1>{waitlisted ? 'Ticket Booked (Waitlisted)' : rac ? 'Ticket Booked (RAC)' : 'Booking Confirmed!'}</h1>
            <p>
              Your ticket has been booked successfully. PNR <strong className="confirmation-pnr">{booking.pnr}</strong> · Amount paid{' '}
              <strong>{formatCurrency(booking.fare.totalAmount, { decimals: true })}</strong>
            </p>
            <p className="small">
              {waitlisted
                ? 'Your ticket is on the waiting list. Track the status with PNR Enquiry — it will be confirmed if berths become available.'
                : `An SMS and email with the ticket details have been sent to +91 ${booking.contact.mobile} and ${booking.contact.email}.`}
            </p>
          </div>
        </section>
      ) : (
        <section className="confirmation-banner failed">
          <CircleX size={54} aria-hidden="true" />
          <div>
            <h1>Booking Failed</h1>
            <p>{booking.failureReason}</p>
            <p className="small">Transaction ID {booking.transactionId}. Any amount debited will be refunded to the original payment source within 3-4 working days.</p>
          </div>
        </section>
      )}

      <div className="confirmation-actions no-print">
        {booked && (
          <button type="button" className="btn btn-secondary" onClick={() => window.print()}>
            <Printer size={18} /> Print / Download ERS
          </button>
        )}
        <Link className="btn btn-outline" to="/my-account/bookings">
          <Ticket size={18} /> My Bookings
        </Link>
        <Link className="btn btn-outline" to={returnLink}>
          <RotateCcw size={18} /> Book Return Ticket
        </Link>
        <Link className="btn btn-ghost" to="/">
          Back to Home
        </Link>
      </div>

      {booked && <TicketView booking={booking} />}
    </div>
  );
}
