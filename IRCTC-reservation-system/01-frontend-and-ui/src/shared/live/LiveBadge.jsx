const LABELS = { connecting: 'Connecting…', reconnecting: 'Reconnecting…', offline: 'Offline' };

// A pulsing dot while the page is receiving live updates.
export default function LiveBadge({ status, label = 'Live', className = '' }) {
  const text = status === 'live' ? label : LABELS[status] ?? label;
  const title =
    status === 'live' ? 'Updates appear here as they happen' : status === 'offline' ? 'Live updates are unavailable; refresh to see changes' : 'Connecting to live updates';
  return (
    <span className={`live-badge is-${status}${className ? ` ${className}` : ''}`} title={title} role="status" aria-live="polite">
      <span className="live-dot" aria-hidden="true" />
      {text}
    </span>
  );
}
