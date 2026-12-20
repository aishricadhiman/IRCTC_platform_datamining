import { useNavigate } from 'react-router-dom';
import { TrainFront } from 'lucide-react';
import { adminTrainsApi } from '../../shared/api/adminServices';
import { useApi } from '../../shared/hooks/useApi';
import { EmptyState, ErrorState, TableSkeleton } from '../components/DataStates';
import { FilterBar, SearchFilter, SelectFilter } from '../components/Filters';
import Pagination from '../components/Pagination';
import { formatPct } from '../consoleUtils';
import { useQueryFilters } from '../hooks/useQueryFilters';

const DEFAULTS = { q: '', status: '', page: 1, pageSize: 20 };
const STATUSES = ['RUNNING', 'CANCELLED', 'DIVERTED'];

function OccupancyMeter({ value }) {
  const pct = Math.max(0, Math.min(100, Number(value ?? 0)));
  const tone = pct >= 90 ? 'hot' : pct >= 65 ? 'warm' : 'cool';
  return (
    <span className="cx-meter" title={`${formatPct(pct)} of berths sold over the next 7 days`}>
      <span className="cx-meter-track" aria-hidden="true">
        <span className={`cx-meter-fill cx-meter-${tone}`} style={{ width: `${pct}%` }} />
      </span>
      <span className="cx-meter-value mono">{formatPct(pct, 0)}</span>
    </span>
  );
}

export default function TrainsPage() {
  const navigate = useNavigate();
  const { filters, setFilters, reset, activeCount } = useQueryFilters(DEFAULTS);
  const { q, status, page, pageSize } = filters;
  const { data, loading, error, reload } = useApi(
    (signal) => adminTrainsApi.list({ q, status, page, pageSize }, signal),
    [q, status, page, pageSize],
  );
  const items = data?.items ?? [];

  return (
    <div className="cx-page stack">
      <FilterBar onReset={reset} activeCount={activeCount}>
        <SearchFilter value={q} onChange={(value) => setFilters({ q: value })} placeholder="Train number, name or station" label="Search trains" width={300} />
        <SelectFilter label="Status" value={status} onChange={(value) => setFilters({ status: value })} options={STATUSES} allLabel="Any status" />
        <span className="small muted cx-hint">Occupancy covers the next 7 departures</span>
      </FilterBar>

      <section className="cx-table-card">
        {loading && !data && <TableSkeleton rows={10} columns={7} />}
        {error && <ErrorState error={error} onRetry={reload} title="Could not load trains" />}
        {!error && data && !items.length && (
          <EmptyState icon={TrainFront} title="No trains match" hint="Search by number (12951), name, or an origin code such as NDLS." />
        )}
        {!error && items.length > 0 && (
          <>
            <div className={`cx-table-scroll${loading ? ' is-stale' : ''}`}>
              <table className="table cx-table">
                <thead>
                  <tr>
                    <th scope="col">Train</th>
                    <th scope="col">Route</th>
                    <th scope="col">Timing</th>
                    <th scope="col">Runs on</th>
                    <th scope="col">Classes</th>
                    <th scope="col">Next 7 days</th>
                    <th scope="col">Occupancy</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((train) => (
                    <tr
                      key={train.number}
                      className="cx-row"
                      tabIndex={0}
                      onClick={() => navigate(`/console/trains/${train.number}`)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') navigate(`/console/trains/${train.number}`);
                      }}
                    >
                      <td>
                        <span className="cx-cell-strong mono">{train.number}</span>
                        <span className="cx-cell-sub">{train.name}</span>
                      </td>
                      <td>
                        <span className="cx-cell-strong mono">
                          {train.from} → {train.to}
                        </span>
                        <span className="cx-cell-sub">{train.typeLabel ?? train.type}</span>
                      </td>
                      <td className="mono nowrap">
                        {train.departure} – {train.arrival}
                      </td>
                      <td>
                        <span className="cx-days" aria-label={`Runs on ${(train.runsOn ?? []).join(', ')}`}>
                          {['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'].map((day) => (
                            <span key={day} className={`cx-day${(train.runsOn ?? []).includes(day) ? ' is-on' : ''}`}>
                              {day[0]}
                            </span>
                          ))}
                        </span>
                      </td>
                      <td>
                        <span className="cx-class-list">
                          {(train.classes ?? []).map((code) => (
                            <span className="cx-class-chip mono" key={code}>
                              {code}
                            </span>
                          ))}
                        </span>
                      </td>
                      <td>
                        <span className="cx-cell-strong mono">{train.next7?.bookings ?? 0} bkg</span>
                        <span className="cx-cell-sub mono">{train.next7?.passengers ?? 0} pax</span>
                      </td>
                      <td>
                        <OccupancyMeter value={train.next7?.occupancyPct} />
                      </td>
                      <td>
                        <span className={`badge ${train.status === 'RUNNING' ? 'badge-success' : train.status === 'CANCELLED' ? 'badge-danger' : 'badge-warning'}`}>
                          {train.status}
                        </span>
                      </td>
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
    </div>
  );
}
