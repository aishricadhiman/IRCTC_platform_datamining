import { BOOKING_STATUS_TONE, PAX_STATUS_TONE, PAYMENT_STATUS_TONE, SEVERITY_TONE } from '../consoleUtils';

// Status is never colour alone: the pill always carries the word too.
export default function StatusPill({ value, kind = 'booking', title }) {
  if (!value) return <span className="muted">--</span>;
  const key = String(value).toUpperCase();
  const map =
    kind === 'payment'
      ? PAYMENT_STATUS_TONE
      : kind === 'pax'
        ? PAX_STATUS_TONE
        : kind === 'severity'
          ? SEVERITY_TONE
          : BOOKING_STATUS_TONE;
  const tone = (kind === 'severity' ? map[String(value).toLowerCase()] : map[key]) ?? 'neutral';
  return (
    <span className={`badge badge-${tone}`} title={title}>
      {kind === 'severity' ? String(value) : key}
    </span>
  );
}

export function SeatSplit({ cnf = 0, rac = 0, wl = 0 }) {
  return (
    <span className="cx-seatsplit mono" title={`${cnf} confirmed, ${rac} RAC, ${wl} waitlisted`}>
      <span className="cx-seat cx-seat-cnf">{cnf}</span>
      <span className="cx-seat cx-seat-rac">{rac}</span>
      <span className="cx-seat cx-seat-wl">{wl}</span>
      <span className="visually-hidden">{`${cnf} confirmed, ${rac} RAC, ${wl} waitlisted`}</span>
    </span>
  );
}
