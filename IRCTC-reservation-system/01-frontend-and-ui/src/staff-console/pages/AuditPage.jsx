import { useRef } from 'react';
import { ScrollText } from 'lucide-react';
import { adminAuditApi } from '../../shared/api/adminServices';
import { useApi } from '../../shared/hooks/useApi';
import { useChangedKeys, useDebouncedCallback, useLiveNotices } from '../../shared/live/useLive';
import { EmptyState, ErrorState, TableSkeleton } from '../components/DataStates';
import { FilterBar, SearchFilter, SelectFilter } from '../components/Filters';
import Pagination from '../components/Pagination';
import { formatDate, relativeTime, shortDateTime } from '../consoleUtils';
import { useQueryFilters } from '../hooks/useQueryFilters';

const DEFAULTS = { q: '', actor: '', action: '', from: '', to: '', page: 1, pageSize: 50 };

const ACTION_TONE = (action = '') => {
  if (action.includes('CANCELLED') || action.includes('DELETED') || action.includes('BLOCKED')) return 'badge-danger';
  if (action.includes('REFUND') || action.includes('CHART')) return 'badge-warning';
  if (action.includes('CREATED') || action.includes('RESENT')) return 'badge-success';
  return 'badge-info';
};

export default function AuditPage() {
  const { filters, setFilters, reset, activeCount } = useQueryFilters(DEFAULTS);
  const { q, actor, action, from, to, page, pageSize } = filters;
  const { data, loading, error, reload } = useApi(
    (signal) => adminAuditApi.list({ q, actor, action, from, to, page, pageSize }, signal),
    [q, actor, action, from, to, page, pageSize],
  );

  const items = data?.items ?? [];

  // Staff actions land on page 1 as they happen, highlighted, without dimming the list.
  const armed = useRef(false);
  const refetch = useDebouncedCallback(() => {
    armed.current = true;
    reload();
  }, 400);
  useLiveNotices((notice) => {
    if (page !== 1) return;
    if ((notice.type === 'activity' && (notice.kind === 'staff' || notice.kind === 'booking.cancelled')) || notice.type === 'resync') refetch();
  });
  const freshEntries = useChangedKeys(data?.items, (entry) => entry.id, () => '', { armed });
  const stale = loading && !armed.current;

  // The API does not publish the roster of actors, so it is derived from what
  // the current page holds (plus whatever is already selected).
  const actors = [...new Set([...(data?.actors ?? []), ...items.map((entry) => entry.actor?.username), actor].filter(Boolean))];
  const actions = data?.actions ?? [
    'BOOKING_CANCELLED',
    'REFUND_SETTLED',
    'TRAIN_UPDATED',
    'INVENTORY_UPDATED',
    'CHART_PREPARED',
    'USER_STATUS_CHANGED',
    'USER_ROLE_CHANGED',
    'ANNOUNCEMENT_CREATED',
    'ANNOUNCEMENT_UPDATED',
    'ANNOUNCEMENT_DELETED',
    'TICKET_RESENT',
  ];

  let lastDay = null;

  return (
    <div className="cx-page stack">
      <FilterBar onReset={reset} activeCount={activeCount}>
        <SearchFilter value={q} onChange={(value) => setFilters({ q: value })} placeholder="Target or summary" label="Search the audit log" width={260} />
        <SelectFilter
          label="Actor"
          value={actor}
          onChange={(value) => setFilters({ actor: value })}
          options={actors}
          allLabel="Anyone"
        />
        <SelectFilter
          label="Action"
          value={action}
          onChange={(value) => setFilters({ action: value })}
          options={actions.map((value) => ({ value, label: value.replaceAll('_', ' ').toLowerCase() }))}
          allLabel="Every action"
        />
      </FilterBar>

      <section className="cx-table-card">
        {loading && !data && <TableSkeleton rows={12} columns={4} />}
        {error && <ErrorState error={error} onRetry={reload} title="Could not load the audit log" />}
        {!error && data && !items.length && (
          <EmptyState icon={ScrollText} title="No activity matches" hint="Every cancellation, refund, inventory change and role change lands here." />
        )}
        {!error && items.length > 0 && (
          <>
            <ol className={`cx-audit${stale ? ' is-stale' : ''}`}>
              {items.map((entry) => {
                const day = (entry.at ?? '').slice(0, 10);
                const newDay = day !== lastDay;
                lastDay = day;
                return (
                  <li key={entry.id} className={`cx-audit-item${freshEntries.has(entry.id) ? ' is-updated' : ''}`}>
                    {newDay && <p className="cx-audit-day eyebrow">{formatDate(day, 'long')}</p>}
                    <div className="cx-audit-row">
                      <span className="cx-audit-time small muted mono" title={shortDateTime(entry.at)}>
                        {(entry.at ?? '').slice(11, 16)}
                      </span>
                      <span className={`badge ${ACTION_TONE(entry.action)} cx-audit-action`}>{entry.action?.replaceAll('_', ' ')}</span>
                      <span className="cx-audit-target mono">{entry.target}</span>
                      <span className="cx-audit-summary">{entry.summary}</span>
                      <span className="cx-audit-actor small">
                        <span className="mono">@{entry.actor?.username}</span>
                        <span className="muted"> · {entry.actor?.role}</span>
                      </span>
                      <span className="cx-audit-rel small muted nowrap">{relativeTime(entry.at)}</span>
                    </div>
                  </li>
                );
              })}
            </ol>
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
    </div>
  );
}
