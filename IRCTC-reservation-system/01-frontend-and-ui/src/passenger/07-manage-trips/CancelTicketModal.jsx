import { useEffect, useState } from 'react';
import { bookingsApi } from '../../shared/api/services';
import { useToast } from '../../shared/context/ToastContext';
import { formatCurrency, formatDate } from '../../shared/utils/format';
import { Alert, PassengerStatus, Spinner } from '../../shared/ui/Feedback';
import Modal from '../../shared/ui/Modal';

export default function CancelTicketModal({ booking, onClose, onCancelled }) {
  const toast = useToast();
  const active = booking.passengers.filter((p) => !p.cancelled);
  const [selected, setSelected] = useState(() => active.map((p) => p.no));
  const [quote, setQuote] = useState(null);
  const [quoteError, setQuoteError] = useState(null);
  const [loadingQuote, setLoadingQuote] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [agreed, setAgreed] = useState(false);

  useEffect(() => {
    if (!selected.length) {
      setQuote(null);
      setQuoteError(null);
      return undefined;
    }
    let ignore = false;
    setLoadingQuote(true);
    bookingsApi
      .cancellationQuote(booking.pnr, selected)
      .then((res) => {
        if (!ignore) {
          setQuote(res);
          setQuoteError(null);
        }
      })
      .catch((err) => {
        if (!ignore) {
          setQuote(null);
          setQuoteError(err);
        }
      })
      .finally(() => !ignore && setLoadingQuote(false));
    return () => {
      ignore = true;
    };
  }, [booking.pnr, selected]);

  const toggle = (no) => setSelected((list) => (list.includes(no) ? list.filter((n) => n !== no) : [...list, no].sort()));

  const confirm = async () => {
    setConfirming(true);
    try {
      const res = await bookingsApi.cancel(booking.pnr, selected);
      toast.success(`Ticket cancelled. Refund of ${formatCurrency(res.cancellation.refundAmount, { decimals: true })} has been initiated.`);
      onCancelled(res.booking);
    } catch (err) {
      setQuoteError(err);
      setConfirming(false);
    }
  };

  return (
    <Modal
      open
      title="CANCEL TICKET"
      size="lg"
      onClose={confirming ? undefined : onClose}
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={confirming}>
            Keep Ticket
          </button>
          <button type="button" className="btn btn-danger" onClick={confirm} disabled={!quote || !agreed || confirming || loadingQuote}>
            {confirming ? 'Cancelling...' : 'Cancel Ticket'}
          </button>
        </>
      }
    >
      <div className="stack">
        <div className="cancel-summary">
          <strong>PNR {booking.pnr}</strong>
          <span>
            {booking.train.number} {booking.train.name} · {booking.journey.from.code} → {booking.journey.to.code} ·{' '}
            {formatDate(booking.journey.departureDate, 'long')} · {booking.classCode}
          </span>
        </div>

        <fieldset className="cancel-passengers">
          <legend className="field-label">Select passengers to cancel</legend>
          {active.map((p) => (
            <label key={p.no} className="check cancel-passenger">
              <input type="checkbox" checked={selected.includes(p.no)} onChange={() => toggle(p.no)} />
              <span className="cancel-passenger-name">
                {p.no}. {p.name} ({p.age}, {p.gender})
              </span>
              <PassengerStatus status={p.currentStatus} />
            </label>
          ))}
        </fieldset>

        {loadingQuote && (
          <div className="row small muted">
            <Spinner size={16} /> Calculating refund...
          </div>
        )}
        {quoteError && <Alert tone="error">{quoteError.message}</Alert>}

        {quote && !loadingQuote && (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Passenger</th>
                  <th>Status</th>
                  <th className="text-right">Fare</th>
                  <th className="text-right">Cancellation Charge</th>
                  <th className="text-right">Refund</th>
                </tr>
              </thead>
              <tbody>
                {quote.passengers.map((row) => (
                  <tr key={row.no}>
                    <td>{row.no}. {row.name}</td>
                    <td>{row.currentStatus}</td>
                    <td className="text-right">{formatCurrency(row.fare)}</td>
                    <td className="text-right">{formatCurrency(row.charge, { decimals: true })}</td>
                    <td className="text-right"><strong>{formatCurrency(row.refund, { decimals: true })}</strong></td>
                  </tr>
                ))}
                <tr className="total-row">
                  <td colSpan={2}><strong>Total</strong></td>
                  <td className="text-right">{formatCurrency(quote.totalFare)}</td>
                  <td className="text-right">{formatCurrency(quote.totalCharges, { decimals: true })}</td>
                  <td className="text-right"><strong className="tone-available">{formatCurrency(quote.totalRefund, { decimals: true })}</strong></td>
                </tr>
              </tbody>
            </table>
          </div>
        )}

        {quote && (
          <>
            <p className="small muted">
              {quote.passengers[0]?.rule}. {quote.note} Departure is in about {Math.max(0, Math.round(quote.hoursToDeparture))} hours.
            </p>
            <label className="check">
              <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
              I understand the refund rules and want to cancel the selected passengers.
            </label>
          </>
        )}
      </div>
    </Modal>
  );
}
