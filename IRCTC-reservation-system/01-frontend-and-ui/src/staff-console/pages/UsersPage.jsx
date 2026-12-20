import { useCallback } from 'react';
import { UserSearch } from 'lucide-react';
import { adminUsersApi } from '../../shared/api/adminServices';
import { useApi } from '../../shared/hooks/useApi';
import { EmptyState, ErrorState, TableSkeleton } from '../components/DataStates';
import { FilterBar, SearchFilter, SelectFilter } from '../components/Filters';
import Pagination from '../components/Pagination';
import UserDrawer from '../components/UserDrawer';
import { formatDate, relativeTime } from '../consoleUtils';
import { useQueryFilters } from '../hooks/useQueryFilters';

const DEFAULTS = { q: '', status: '', role: '', page: 1, pageSize: 20, u: '' };

export default function UsersPage() {
  const { filters, setFilters, reset, activeCount } = useQueryFilters(DEFAULTS);
  const { q, status, role, page, pageSize, u } = filters;
  const { data, loading, error, reload } = useApi(
    (signal) => adminUsersApi.list({ q, status, role, page, pageSize }, signal),
    [q, status, role, page, pageSize],
  );
  const items = data?.items ?? [];
  const open = useCallback((user) => setFilters({ u: user.id }, { replace: true }), [setFilters]);

  return (
    <div className="cx-page stack">
      <FilterBar onReset={reset} activeCount={activeCount - (u ? 1 : 0)}>
        <SearchFilter value={q} onChange={(value) => setFilters({ q: value })} placeholder="Name, username, email or mobile" label="Search users" width={300} />
        <SelectFilter label="Status" value={status} onChange={(value) => setFilters({ status: value })} options={['ACTIVE', 'BLOCKED']} allLabel="Any status" />
        <SelectFilter label="Role" value={role} onChange={(value) => setFilters({ role: value })} options={['passenger', 'staff', 'admin']} allLabel="Any role" />
      </FilterBar>

      <section className="cx-table-card">
        {loading && !data && <TableSkeleton rows={10} columns={7} />}
        {error && <ErrorState error={error} onRetry={reload} title="Could not load users" />}
        {!error && data && !items.length && (
          <EmptyState icon={UserSearch} title="No accounts match" hint="Search by username, email or the mobile number on the booking." />
        )}
        {!error && items.length > 0 && (
          <>
            <div className={`cx-table-scroll${loading ? ' is-stale' : ''}`}>
              <table className="table cx-table">
                <thead>
                  <tr>
                    <th scope="col">User</th>
                    <th scope="col">Contact</th>
                    <th scope="col">Role</th>
                    <th scope="col">Status</th>
                    <th scope="col" className="text-right">Bookings</th>
                    <th scope="col">Last booking</th>
                    <th scope="col">Joined</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((user) => (
                    <tr
                      key={user.id}
                      className={`cx-row${u === user.id ? ' is-selected' : ''}`}
                      tabIndex={0}
                      onClick={() => open(user)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          open(user);
                        }
                      }}
                    >
                      <td>
                        <span className="cx-cell-strong">{user.fullName}</span>
                        <span className="cx-cell-sub mono">@{user.username}</span>
                      </td>
                      <td>
                        <span className="cx-cell-strong mono">{user.mobile}</span>
                        <span className="cx-cell-sub cx-ellipsis">{user.email}</span>
                      </td>
                      <td>
                        <span className={`badge ${user.role === 'admin' ? 'badge-info' : user.role === 'staff' ? 'badge-warning' : 'badge-neutral'}`}>
                          {user.role}
                        </span>
                      </td>
                      <td>
                        <span className={`badge ${user.status === 'BLOCKED' ? 'badge-danger' : 'badge-success'}`}>{user.status}</span>
                      </td>
                      <td className="mono text-right">{user.bookings ?? 0}</td>
                      <td className="small muted nowrap">{user.lastBookingAt ? relativeTime(user.lastBookingAt) : '--'}</td>
                      <td className="small muted nowrap">{formatDate((user.createdAt ?? '').slice(0, 10), 'irctc')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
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

      <UserDrawer userId={u} open={Boolean(u)} onClose={() => setFilters({ u: '' }, { replace: true })} onChanged={reload} />
    </div>
  );
}
