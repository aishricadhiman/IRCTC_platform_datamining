import { CircleAlert, Inbox, RefreshCw } from 'lucide-react';

// Every list in the console has three non-happy states, and they always look
// the same: a skeleton with the table's own column rhythm, a real empty state
// that says what to do next, and an error state with a retry.

export function TableSkeleton({ rows = 8, columns = 6, className = '' }) {
  return (
    <div className={`cx-skeleton ${className}`} aria-hidden="true">
      {Array.from({ length: rows }).map((_, rowIndex) => (
        <div className="cx-skeleton-row" key={rowIndex}>
          {Array.from({ length: columns }).map((__, colIndex) => (
            <span className="cx-skeleton-cell" key={colIndex} style={{ animationDelay: `${(rowIndex * columns + colIndex) * 18}ms` }} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function BlockSkeleton({ height = 220, label = 'Loading' }) {
  return (
    <div className="cx-block-skeleton" style={{ height }} role="status" aria-live="polite">
      <span className="visually-hidden">{label}</span>
    </div>
  );
}

export function EmptyState({ title = 'Nothing here yet', hint, action, icon: Icon = Inbox }) {
  return (
    <div className="cx-empty">
      <span className="cx-empty-icon" aria-hidden="true">
        <Icon size={22} />
      </span>
      <p className="cx-empty-title">{title}</p>
      {hint && <p className="cx-empty-hint">{hint}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ error, onRetry, title = 'Could not load this view' }) {
  const message = error?.message ?? 'Something went wrong.';
  const code = error?.code && !String(error.code).startsWith('HTTP_') ? error.code : null;
  return (
    <div className="cx-error" role="alert">
      <span className="cx-error-icon" aria-hidden="true">
        <CircleAlert size={22} />
      </span>
      <div className="cx-error-text">
        <p className="cx-empty-title">{title}</p>
        <p className="cx-empty-hint">
          {message}
          {code ? ` (${code})` : ''}
        </p>
      </div>
      {onRetry && (
        <button type="button" className="btn btn-outline btn-sm" onClick={onRetry}>
          <RefreshCw size={15} aria-hidden="true" /> Retry
        </button>
      )}
    </div>
  );
}

// Wraps a list region: picks the right state so pages stay declarative.
export function AsyncSection({ loading, error, isEmpty, onRetry, skeleton, empty, children }) {
  if (loading) return skeleton ?? <TableSkeleton />;
  if (error) return <ErrorState error={error} onRetry={onRetry} />;
  if (isEmpty) return empty ?? <EmptyState />;
  return children;
}
