import { CircleCheck, CircleX, Info, RefreshCw, TriangleAlert } from 'lucide-react';
import { availabilityTone } from '../utils/format';

export function Spinner({ size = 22, label }) {
  return (
    <span className="spinner" style={{ width: size, height: size }} role={label ? 'status' : undefined} aria-label={label} />
  );
}

export function LoadingBlock({ label = 'Please wait...' }) {
  return (
    <div className="loading-block" role="status">
      <Spinner size={36} />
      <span>{label}</span>
    </div>
  );
}

export function PageLoader({ label = 'Please Wait...' }) {
  return (
    <div className="page-loader" role="alert" aria-busy="true">
      <div className="page-loader-box">
        <Spinner size={30} />
        {label}
      </div>
    </div>
  );
}

const ALERT_ICONS = { info: Info, success: CircleCheck, warning: TriangleAlert, error: CircleX };

export function Alert({ tone = 'info', title, children, onRetry, className = '' }) {
  const Icon = ALERT_ICONS[tone];
  return (
    <div className={`alert alert-${tone} ${className}`} role={tone === 'error' ? 'alert' : 'status'}>
      <Icon size={20} aria-hidden="true" />
      <div>
        {title && <span className="alert-title">{title}</span>}
        {children}
        {onRetry && (
          <div className="alert-actions">
            <button type="button" className="btn btn-outline btn-sm" onClick={onRetry}>
              <RefreshCw size={14} /> Try again
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export function EmptyState({ icon: Icon, title, children, action }) {
  return (
    <div className="empty-state">
      {Icon && (
        <div className="empty-state-icon">
          <Icon size={34} aria-hidden="true" />
        </div>
      )}
      <h3>{title}</h3>
      {children && <div>{children}</div>}
      {action}
    </div>
  );
}

export function AvailabilityText({ availability, className = '' }) {
  if (!availability) return null;
  return <span className={`availability tone-${availabilityTone(availability.type)} ${className}`}>{availability.label}</span>;
}

const BOOKING_STATUS_TONES = {
  BOOKED: 'green',
  PARTIALLY_CANCELLED: 'amber',
  CANCELLED: 'gray',
  PENDING_PAYMENT: 'orange',
  PAYMENT_FAILED: 'red',
  FAILED: 'red',
  EXPIRED: 'gray',
};

export function BookingStatusBadge({ status, label }) {
  return <span className={`badge badge-${BOOKING_STATUS_TONES[status] ?? 'gray'}`}>{label ?? status}</span>;
}

export function PassengerStatus({ status }) {
  if (!status) return <span className="muted">-</span>;
  return <span className={`passenger-status tone-${availabilityTone(status.status)}`}>{status.label}</span>;
}
