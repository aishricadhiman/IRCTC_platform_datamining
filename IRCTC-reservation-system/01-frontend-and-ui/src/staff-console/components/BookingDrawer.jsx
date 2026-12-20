import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CircleCheck, Mail, MessageSquare, Ticket, TrainFront, Undo2, User } from 'lucide-react';
import { adminBookingsApi } from '../../shared/api/adminServices';
import { useApi } from '../../shared/hooks/useApi';
import { formatCurrency, formatDate, relativeTime, shortDateTime } from '../consoleUtils';
import ConfirmDialog from './ConfirmDialog';
import Drawer from './Drawer';
import { BlockSkeleton, ErrorState } from './DataStates';
import StatusPill from './StatusPill';
import { useConsole } from '../ConsoleContext';

export default function BookingDrawer({ idOrPnr, open, onClose, onChanged }) {
  const { toast } = useConsole();
  const { data, loading, error, reload } = useApi((signal) => adminBookingsApi.get(idOrPnr, signal), [idOrPnr], {
    enabled: Boolean(idOrPnr && open),
  });
  const [selected, setSelected] = useState([]);
  const [quote, setQuote] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    setSelected([]);
    setQuote(null);
    setReason('');
    setConfirmOpen(false);
  }, [idOrPnr]);

  const passengers = data?.paxList ?? data?.passengers ?? [];
  const cancellable = useMemo(() => passengers.filter((p) => !p.cancelled), [passengers]);
  const canCancel = data?.permissions?.canCancel !== false && cancellable.length > 0;

  const toggle = (no) => setSelected((list) => (list.includes(no) ? list.filter((n) => n !== no) : [...list, no]));

  const startCancel = async () => {
    setBusy(true);
    try {
      const preview = await adminBookingsApi.cancelQuote(idOrPnr, selected);
      setQuote(preview);
      setConfirmOpen(true);
    } catch (err) {
      toast.error(err.message ?? 'Could not price this cancellation.');
    } finally {
      setBusy(false);
    }
  };

  const confirmCancel = async () => {
    setBusy(true);
    try {
      await adminBookingsApi.cancel(idOrPnr, { passengerNos: selected, reason: reason.trim() });
      toast.success(`Cancelled ${selected.length} passenger${selected.length > 1 ? 's' : ''} on PNR ${data?.pnr}`);
      setConfirmOpen(false);
      setSelected([]);
      setReason('');
      reload();
      onChanged?.();
    } catch (err) {
      toast.error(err.message ?? 'Cancellation failed.');
    } finally {
      setBusy(false);
    }
  };

  const resend = async (channel) => {
    try {
      const result = await adminBookingsApi.resend(idOrPnr, channel);
      toast.success(`Ticket sent by ${channel} to ${result.to}`);
      onChanged?.();
    } catch (err) {
      toast.error(err.message ?? 'Could not resend the ticket.');
    }
  };

  const payment = data?.payments?.[0];
  const refund = data?.refunds?.[0];

  return (
    <>
      <Drawer
        open={open}
        onClose={onClose}
        width={560}
        eyebrow={data ? `${data.trainNumber} · ${data.classCode} · ${data.quota}` : 'Booking'}
        title={data ? `PNR ${data.pnr}` : 'Loading booking'}
        subtitle={data ? `${data.fromName ?? data.from} → ${data.toName ?? data.to} · ${formatDate(data.journeyDate, 'long')}` : undefined}
        actions={
          data && (
            <>
              <StatusPill value={data.status} />
              <StatusPill value={data.paymentStatus} kind="payment" />
              {data.chartPrepared && <span className="badge badge-info">Charted</span>}
              <div className="spacer" />
              <button type="button" className="btn btn-outline btn-sm" onClick={() => resend('email')}>
                <Mail size={14} aria-hidden="true" /> Email
              </button>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => resend('sms')}>
                <MessageSquare size={14} aria-hidden="true" /> SMS
              </button>
            </>
          )
        }
        footer={
          data && (
            <>
              <p className="small muted">
                {selected.length ? `${selected.length} passenger${selected.length > 1 ? 's' : ''} selected` : 'Select passengers to cancel'}
              </p>
              <div className="spacer" />
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={!canCancel || !selected.length || busy}
                onClick={startCancel}
                title={canCancel ? undefined : 'This booking can no longer be cancelled'}
              >
                <Undo2 size={15} aria-hidden="true" /> Cancel selected
              </button>
            </>
          )
        }
      >
        {loading && !data && <BlockSkeleton height={280} label="Loading booking" />}
        {error && <ErrorState error={error} onRetry={reload} title="Could not load this booking" />}
        {data && (
          <div className="stack cx-drawer-stack">
            <section className="cx-drawer-section">
              <h3 className="cx-drawer-h3">
                <User size={15} aria-hidden="true" /> Passenger account
              </h3>
              <div className="cx-kv">
                <div>
                  <dt>Name</dt>
                  <dd>{data.user?.fullName ?? '--'}</dd>
                </div>
                <div>
                  <dt>Username</dt>
                  <dd className="mono">{data.user?.username ? `@${data.user.username}` : '--'}</dd>
                </div>
                <div>
                  <dt>Mobile</dt>
                  <dd className="mono">{data.user?.mobile ?? '--'}</dd>
                </div>
                <div>
                  <dt>Email</dt>
                  <dd className="cx-ellipsis">{data.user?.email ?? '--'}</dd>
                </div>
              </div>
              {data.user?.id && (
                <Link className="small cx-link" to={`/console/users?u=${data.user.id}`}>
                  Open user record
                </Link>
              )}
            </section>

            <section className="cx-drawer-section">
              <h3 className="cx-drawer-h3">
                <Ticket size={15} aria-hidden="true" /> Passengers ({passengers.length})
              </h3>
              <table className="table cx-mini-table">
                <thead>
                  <tr>
                    <th scope="col" className="cx-check-col">
                      <span className="visually-hidden">Select</span>
                    </th>
                    <th scope="col">Passenger</th>
                    <th scope="col">Booking</th>
                    <th scope="col">Current</th>
                    <th scope="col" className="text-right">Fare</th>
                  </tr>
                </thead>
                <tbody>
                  {passengers.map((passenger) => (
                    <tr key={passenger.no} className={passenger.cancelled ? 'is-cancelled' : ''}>
                      <td>
                        <label className="check">
                          <input
                            type="checkbox"
                            checked={selected.includes(passenger.no)}
                            disabled={passenger.cancelled || !canCancel}
                            onChange={() => toggle(passenger.no)}
                          />
                          <span className="visually-hidden">Select {passenger.name}</span>
                        </label>
                      </td>
                      <td>
                        <span className="cx-cell-strong">{passenger.name}</span>
                        <span className="cx-cell-sub">
                          {passenger.age} · {passenger.gender} · {passenger.berthPreference ?? 'NO'}
                        </span>
                      </td>
                      <td>
                        <StatusPill value={passenger.bookingStatus?.status} kind="pax" />
                        <span className="cx-cell-sub mono">
                          {passenger.bookingStatus?.label ??
                            (passenger.bookingStatus?.coach
                              ? `${passenger.bookingStatus.coach}/${passenger.bookingStatus.berth}`
                              : `#${passenger.bookingStatus?.number ?? '--'}`)}
                        </span>
                      </td>
                      <td>
                        <StatusPill value={passenger.currentStatus?.status} kind="pax" />
                      </td>
                      <td className="mono text-right">{formatCurrency(passenger.fareBreakup?.total ?? passenger.fare ?? 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <section className="cx-drawer-section">
              <h3 className="cx-drawer-h3">
                <TrainFront size={15} aria-hidden="true" /> Payment
              </h3>
              <div className="cx-kv">
                <div>
                  <dt>Amount</dt>
                  <dd className="mono">{formatCurrency(data.amount ?? data.fare?.totalAmount)}</dd>
                </div>
                <div>
                  <dt>Method</dt>
                  <dd>{data.paymentMethod ?? payment?.method ?? '--'}</dd>
                </div>
                <div>
                  <dt>Gateway ref</dt>
                  <dd className="mono cx-ellipsis">{payment?.gatewayRef ?? '--'}</dd>
                </div>
                <div>
                  <dt>Captured</dt>
                  <dd>{payment?.completedAt ? shortDateTime(payment.completedAt) : 'Not captured'}</dd>
                </div>
              </div>
              {refund && (
                <p className={`cx-refund-note ${refund.status === 'SETTLED' ? 'is-settled' : 'is-pending'}`}>
                  <CircleCheck size={14} aria-hidden="true" />
                  Refund {formatCurrency(refund.amount)} — {refund.status === 'SETTLED' ? `settled ${relativeTime(refund.settledAt)}` : 'pending settlement'}
                  {refund.status !== 'SETTLED' && (
                    <Link className="cx-link" to={`/console/payments?q=${data.pnr}`}>
                      Settle
                    </Link>
                  )}
                </p>
              )}
            </section>

            <section className="cx-drawer-section">
              <h3 className="cx-drawer-h3">Timeline</h3>
              <ol className="cx-timeline">
                {(data.timeline ?? []).map((event, index) => (
                  <li key={`${event.event}-${index}`} className={`cx-timeline-item cx-tl-${(event.event ?? '').toLowerCase()}`}>
                    <span className="cx-timeline-dot" aria-hidden="true" />
                    <div>
                      <p className="cx-timeline-label">{event.label ?? event.event}</p>
                      {event.detail && <p className="cx-timeline-detail">{event.detail}</p>}
                    </div>
                    <span className="cx-timeline-time small muted nowrap">{shortDateTime(event.at)}</span>
                  </li>
                ))}
              </ol>
            </section>
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={confirmOpen}
        title={`Cancel ${selected.length} passenger${selected.length > 1 ? 's' : ''}?`}
        intro={`PNR ${data?.pnr} · ${data?.trainNumber} · ${formatDate(data?.journeyDate ?? '', 'long')}`}
        confirmLabel={`Cancel and refund ${formatCurrency(quote?.refundAmount ?? 0)}`}
        busy={busy}
        disabled={reason.trim().length < 3}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={confirmCancel}
      >
        <ul className="cx-consequence">
          <li>
            <span>Passengers</span>
            <strong>
              {passengers
                .filter((p) => selected.includes(p.no))
                .map((p) => p.name)
                .join(', ')}
            </strong>
          </li>
          <li>
            <span>Fare charged</span>
            <strong className="mono">{formatCurrency(quote?.fareCharged ?? 0)}</strong>
          </li>
          <li>
            <span>Cancellation charge</span>
            <strong className="mono">− {formatCurrency((quote?.cancellationCharge ?? 0) + (quote?.gstOnCharge ?? 0))}</strong>
          </li>
          <li className="cx-consequence-total">
            <span>Refund to passenger</span>
            <strong className="mono">{formatCurrency(quote?.refundAmount ?? 0)}</strong>
          </li>
        </ul>
        {(quote?.rows ?? []).some((row) => row.rule) && (
          <p className="cx-consequence-note">{quote.rows.find((row) => row.rule)?.rule}</p>
        )}
        {quote?.note && <p className="cx-consequence-note">{quote.note}</p>}
        <label className="field">
          <span className="field-label">
            Reason for cancellation <span className="required">*</span>
          </span>
          <textarea
            className="textarea"
            rows={2}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="e.g. Passenger requested at counter — train rescheduled"
          />
          <span className="field-hint">Recorded in the audit log against your account. Minimum 3 characters.</span>
        </label>
      </ConfirmDialog>
    </>
  );
}
