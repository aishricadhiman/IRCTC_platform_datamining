import { useState } from 'react';
import { FileDown, LoaderCircle } from 'lucide-react';
import { adminReportsApi } from '../../shared/api/adminServices';
import { useApi } from '../../shared/hooks/useApi';
import { BlockSkeleton, EmptyState, ErrorState } from '../components/DataStates';
import { SegmentedControl, SummaryStrip } from '../components/Filters';
import HBarChart from '../components/charts/HBarChart';
import LineAreaChart from '../components/charts/LineAreaChart';
import { compactCurrency, compactNumber, formatDate, formatPct, rangeFor } from '../consoleUtils';
import { useQueryFilters } from '../hooks/useQueryFilters';
import { useConsole } from '../ConsoleContext';

const fallbackRange = rangeFor('30d');
const DEFAULTS = { from: fallbackRange.from, to: fallbackRange.to, interval: 'day', groupBy: 'route', exportType: 'bookings' };

export default function ReportsPage() {
  const { toast } = useConsole();
  const { filters, setFilters } = useQueryFilters(DEFAULTS);
  const { from, to, interval, groupBy, exportType } = filters;
  const [exporting, setExporting] = useState(false);

  const revenue = useApi((signal) => adminReportsApi.revenue({ from, to, interval }, signal), [from, to, interval]);
  const occupancy = useApi((signal) => adminReportsApi.occupancy({ from, to, groupBy }, signal), [from, to, groupBy]);

  const series = revenue.data?.series ?? [];
  const totals = revenue.data?.totals ?? {};
  const rows = occupancy.data?.rows ?? [];

  const exportCsv = async () => {
    setExporting(true);
    try {
      const filename = await adminReportsApi.exportCsv({ type: exportType, from, to });
      toast.success(`Downloaded ${filename}`);
    } catch (err) {
      toast.error(err.message ?? 'Export failed');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="cx-page stack">
      <section className="card cx-card">
        <header className="card-header cx-report-head">
          <h2 className="card-title">Revenue over time</h2>
          <span className="small muted nowrap">
            {formatDate(from, 'dayMonth')} – {formatDate(to, 'dayMonth')}
          </span>
          <div className="spacer" />
          <SegmentedControl
            label="Interval"
            value={interval}
            onChange={(value) => setFilters({ interval: value })}
            options={[
              { value: 'day', label: 'Daily' },
              { value: 'week', label: 'Weekly' },
            ]}
          />
          <label className="cx-inline-field">
            <span className="cx-inline-label">Export</span>
            <select className="select cx-select-sm" value={exportType} onChange={(event) => setFilters({ exportType: event.target.value })}>
              {['bookings', 'payments', 'occupancy'].map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="btn btn-outline btn-sm" onClick={exportCsv} disabled={exporting}>
            {exporting ? <LoaderCircle size={15} className="cx-spin" aria-hidden="true" /> : <FileDown size={15} aria-hidden="true" />}
            {exporting ? 'Preparing…' : 'Export CSV'}
          </button>
        </header>
        <div className="card-body">
          {revenue.loading && !revenue.data && <BlockSkeleton height={280} label="Loading revenue" />}
          {revenue.error && <ErrorState error={revenue.error} onRetry={revenue.reload} title="Could not load the revenue report" />}
          {!revenue.error && revenue.data && series.length === 0 && (
            <EmptyState title="No revenue in this window" hint="Pick a wider range in the top bar." />
          )}
          {!revenue.error && series.length > 0 && (
            <>
              <SummaryStrip
                items={[
                  { label: 'Bookings', value: compactNumber(totals.bookings) },
                  { label: 'Gross revenue', value: compactCurrency(totals.revenue) },
                  { label: 'Refunds', value: compactCurrency(totals.refunds), tone: 'warn' },
                  { label: 'Net', value: compactCurrency(totals.net) },
                ]}
              />
              <LineAreaChart
                title={`Revenue by ${interval}`}
                data={series.map((row) => ({
                  label: interval === 'week' ? formatDate(row.bucket, 'dayMonth') : formatDate(row.bucket, 'dayMonth'),
                  value: row.revenue,
                  value2: row.net,
                }))}
                valueFormat={compactCurrency}
                seriesLabel="Gross revenue"
                series2Label="Net of refunds"
                labelEvery={series.length > 20 ? 3 : 2}
                height={280}
              />
            </>
          )}
        </div>
      </section>

      <section className="card cx-card">
        <header className="card-header">
          <h2 className="card-title">Occupancy</h2>
          <div className="spacer" />
          <SegmentedControl
            label="Group by"
            value={groupBy}
            onChange={(value) => setFilters({ groupBy: value })}
            options={[
              { value: 'route', label: 'By route' },
              { value: 'class', label: 'By class' },
              { value: 'train', label: 'By train' },
            ]}
          />
        </header>
        <div className="card-body">
          {occupancy.loading && !occupancy.data && <BlockSkeleton height={260} label="Loading occupancy" />}
          {occupancy.error && <ErrorState error={occupancy.error} onRetry={occupancy.reload} title="Could not load occupancy" />}
          {!occupancy.error && occupancy.data && rows.length === 0 && <EmptyState title="Nothing travelled in this window" />}
          {!occupancy.error && rows.length > 0 && (
            <div className="cx-grid cx-grid-1-1 cx-occ-grid">
              <HBarChart
                title={`Occupancy by ${groupBy}`}
                data={rows.slice(0, 10).map((row) => ({ key: row.key, label: row.label, value: row.occupancyPct, booked: row.booked }))}
                valueFormat={(v) => formatPct(v, 1)}
                secondaryFormat={(row) => `${row.booked} pax`}
                color="var(--brand-600)"
                max={100}
              />
              <div className="cx-table-scroll">
                <table className="table cx-table cx-table-dense">
                  <thead>
                    <tr>
                      <th scope="col">{groupBy === 'class' ? 'Class' : groupBy === 'train' ? 'Train' : 'Route'}</th>
                      <th scope="col" className="text-right">Capacity</th>
                      <th scope="col" className="text-right">Booked</th>
                      <th scope="col" className="text-right">Occupancy</th>
                      <th scope="col" className="text-right">Waitlisted</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.key}>
                        <td className="cx-cell-strong">{row.label}</td>
                        <td className="mono text-right">{compactNumber(row.capacity)}</td>
                        <td className="mono text-right">{compactNumber(row.booked)}</td>
                        <td className="mono text-right">{formatPct(row.occupancyPct, 1)}</td>
                        <td className={`mono text-right ${row.waitlisted ? 'cx-warn-text' : ''}`}>{row.waitlisted ?? 0}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
