import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Printer, XCircle } from 'lucide-react';
import { bookingsApi } from '../../shared/api/services';
import { Alert, LoadingBlock } from '../../shared/ui/Feedback';
import CancelTicketModal from './CancelTicketModal';
import TicketView from '../06-ticket/TicketView';
import { useDocumentTitle } from '../../shared/hooks/common';
import { useApi } from '../../shared/hooks/useApi';

export default function TicketPage() {
  const { id } = useParams();
  useDocumentTitle(`Ticket ${id}`);
  const { data, error, loading, reload, setData } = useApi(() => bookingsApi.get(id), [id]);
  const [cancelOpen, setCancelOpen] = useState(false);
  const booking = data?.booking;

  if (loading && !booking) return <LoadingBlock label="Loading ticket..." />;
  if (error) return <Alert tone="error" title="Could not load ticket" onRetry={reload}>{error.message}</Alert>;
  if (!booking) return null;

  return (
    <div className="stack">
      <div className="ticket-toolbar no-print">
        <Link to="/my-account/bookings" className="btn btn-ghost btn-sm">
          <ArrowLeft size={16} /> Back to My Bookings
        </Link>
        <span className="spacer" />
        {booking.pnr && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => window.print()}>
            <Printer size={16} /> Print ERS
          </button>
        )}
        {booking.canCancel && (
          <button type="button" className="btn btn-danger btn-sm" onClick={() => setCancelOpen(true)}>
            <XCircle size={16} /> Cancel Ticket
          </button>
        )}
      </div>
      <TicketView booking={booking} />
      {cancelOpen && (
        <CancelTicketModal
          booking={booking}
          onClose={() => setCancelOpen(false)}
          onCancelled={(updated) => {
            setData({ booking: updated });
            setCancelOpen(false);
          }}
        />
      )}
    </div>
  );
}
