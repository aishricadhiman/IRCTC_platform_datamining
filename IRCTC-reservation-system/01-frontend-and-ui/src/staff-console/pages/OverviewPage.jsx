import { useCallback } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, CircleAlert, Info, TriangleAlert } from 'lucide-react';
import { adminOverviewApi } from '../../shared/api/adminServices';
import { useApi } from '../../shared/hooks/useApi';
import { useChangedKeys, useDebouncedCallback, useLiveNotices } from '../../shared/live/useLive';
import BarChart from '../components/charts/BarChart';
import DonutChart from '../components/charts/DonutChart';
import HBarChart from '../components/charts/HBarChart';
import { STATUS_COLORS } from '../components/charts/chartUtils';
import { AsyncSection, BlockSkeleton, EmptyState, ErrorState } from '../components/DataStates';
import KpiTile from '../components/KpiTile';
import LiveActivity from '../components/LiveActivity';
import StatusPill, { SeatSplit } from '../components/StatusPill';
import { compactCurrency, compactNumber, formatCurrency, formatDate, formatPct, relativeTime, todayIst } from '../consoleUtils';

const ALERT_ICON = { critical: CircleAlert, warning: TriangleAlert, info: Info };

export default function OverviewPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const date = params.get('date') ?? todayIst();

  const { data, loading, error, reload } = useApi((signal) => adminOverviewApi.get(date, signal), [date]);

  const openBooking = useCallback((pnr) => navigate(`/console/bookings?q=${pnr}`), [navigate]);

  // Today's figures follow what is happening: a booking, a cancellation or a staff
  // action refetches them (once a burst settles). Past days don't change.
  const isToday = date === todayIst();
  const refetch = useDebouncedCallback(reload, 800);
  useLiveNotices((notice) => {
    if (isToday && ['activity', 'seats', 'resync'].includes(notice.type)) refetch();
  });
  const changedBookings = useChangedKeys(data?.recentBookings, (b) => b.id, (b) => `${b.status}|${b.cnf}|${b.rac}|${b.wl}`);

  if (loading && !data) {
    return (
      <div className="cx-page stack">
        <div className="cx-kpi-grid">
          {Array.from({ length: 8 }).map((_, i) => (
            <BlockSkeleton key={i} height={104} label="Loading key figures" />
          ))}
        </div>
        <BlockSkeleton height={300} label="Loading charts" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="cx-page">
        <ErrorState error={error} onRetry={reload} title="Could not load today’s figures" />
      </div>
    );
  }

  const kpis = data?.kpis ?? {};
  const hourly = data?.bookingsByHour ?? [];
  const peakIndex = hourly.reduce((best, point, index, list) => (point.bookings > (list[best]?.bookings ?? -1) ? index : best), 0);
  const statusSplit = data?.statusSplit ?? [];
  const totalPax = statusSplit.reduce((sum, row) => sum + (row.passengers ?? 0), 0);

  return (
    <div className="cx-page stack">
      <div className="cx-kpi-grid">
        <KpiTile label="Bookings" value={compactNumber(kpis.bookings?.value)} deltaPct={kpis.bookings?.deltaPct} to="/console/bookings" />
        <KpiTile label="Revenue" value={compactCurrency(kpis.revenue?.value)} deltaPct={kpis.revenue?.deltaPct} to="/console/payments" />
        <KpiTile label="Passengers" value={compactNumber(kpis.passengers?.value)} deltaPct={kpis.passengers?.deltaPct} />
        <KpiTile label="Occupancy" value={formatPct(kpis.occupancyPct?.value)} deltaPct={kpis.occupancyPct?.deltaPct} to="/console/reports" />
        <KpiTile
          label="Cancellations"
          value={compactNumber(kpis.cancellations?.value)}
          deltaPct={kpis.cancellations?.deltaPct}
          goodWhen="down"
          to="/console/bookings?status=CANCELLED"
        />
        <KpiTile
          label="Waitlisted pax"
          value={compactNumber(kpis.waitlistedPax?.value)}
          deltaPct={kpis.waitlistedPax?.deltaPct}
          goodWhen="down"
          to="/console/trains"
        />
        <KpiTile
          label="Failed payments"
          value={compactNumber(kpis.failedPayments?.value)}
          deltaPct={kpis.failedPayments?.deltaPct}
          goodWhen="down"
          to="/console/payments?status=FAILED"
        />
        <KpiTile
          label="Refunds due"
          value={compactCurrency(kpis.refundsDue?.value)}
          note={`${kpis.refundsDue?.count ?? 0} awaiting settlement`}
          to="/console/payments?status=REFUNDED"
          emphasis
        />
      </div>

      {isToday && <LiveActivity />}

      <div className="cx-grid cx-grid-2-1">
        <section className="card cx-card">
          <header className="card-header">
            <h2 className="card-title">Bookings by hour</h2>
            <span className="small muted">{formatDate(date, 'long')}</span>
            <div className="spacer" />
            <span className="chip cx-chip-static">
              Peak {String(peakIndex).padStart(2, '0')}:00 · {hourly[peakIndex]?.bookings ?? 0} bookings
            </span>
          </header>
          <div className="card-body">
            <BarChart
              title={`Bookings by hour on ${date}`}
              data={hourly.map((point) => ({ label: `${String(point.hour).padStart(2, '0')}`, value: point.bookings }))}
              valueFormat={(v) => String(Math.round(v))}
              labelEvery={2}
              highlightIndex={peakIndex}
              unit=" bookings"
              height={236}
            />
          </div>
        </section>

        <section className="card cx-card">
          <header className="card-header">
            <h2 className="card-title">PNR status split</h2>
          </header>
          <div className="card-body cx-donut-body">
            <DonutChart
              title="Passengers by reservation status"
              centreLabel="passengers"
              centreValue={compactNumber(totalPax)}
              data={statusSplit.map((row) => ({ label: row.status, value: row.passengers, color: STATUS_COLORS[row.status] }))}
              valueFormat={(v) => compactNumber(v)}
              size={186}
            />
          </div>
        </section>
      </div>

      <div className="cx-grid cx-grid-3">
        <section className="card cx-card">
          <header className="card-header">
            <h2 className="card-title">Revenue by class</h2>
          </header>
          <div className="card-body">
            <AsyncSection isEmpty={!(data?.revenueByClass ?? []).length} empty={<EmptyState title="No paid bookings yet today" />}>
              <HBarChart
                title="Revenue by travel class"
                data={(data?.revenueByClass ?? []).map((row) => ({ key: row.classCode, label: row.classCode, value: row.revenue, bookings: row.bookings }))}
                valueFormat={compactCurrency}
                secondaryFormat={(row) => `${row.bookings} bkg`}
              />
            </AsyncSection>
          </div>
        </section>

        <section className="card cx-card">
          <header className="card-header">
            <h2 className="card-title">Top routes</h2>
            <div className="spacer" />
            <Link className="small cx-link" to="/console/reports?groupBy=route">
              Full report <ArrowRight size={13} aria-hidden="true" />
            </Link>
          </header>
          <div className="card-body">
            <AsyncSection isEmpty={!(data?.topRoutes ?? []).length} empty={<EmptyState title="No routes booked today" />}>
              <HBarChart
                title="Top routes by bookings"
                color="var(--brand-600)"
                data={(data?.topRoutes ?? []).map((row) => ({
                  key: `${row.from}-${row.to}`,
                  label: `${row.from} → ${row.to}`,
                  value: row.revenue,
                  bookings: row.bookings,
                }))}
                valueFormat={compactCurrency}
                secondaryFormat={(row) => `${row.bookings} bkg`}
              />
            </AsyncSection>
          </div>
        </section>

        <section className="card cx-card">
          <header className="card-header">
            <h2 className="card-title">Operational alerts</h2>
            <div className="spacer" />
            <span className="badge badge-neutral">{(data?.alerts ?? []).length}</span>
          </header>
          <div className="card-body cx-alert-body">
            <AsyncSection
              isEmpty={!(data?.alerts ?? []).length}
              empty={<EmptyState title="Nothing needs attention" hint="Charts prepared, payments settling, waitlists normal." />}
            >
              <ul className="cx-alert-list">
                {(data?.alerts ?? []).map((alert) => {
                  const Icon = ALERT_ICON[alert.severity] ?? Info;
                  return (
                    <li key={alert.id}>
                      <Link to={alert.action ?? '#'} className={`cx-alert cx-alert-${alert.severity}`}>
                        <span className="cx-alert-icon" aria-hidden="true">
                          <Icon size={16} />
                        </span>
                        <span className="cx-alert-text">
                          <strong>{alert.title}</strong>
                          <span>{alert.detail}</span>
                        </span>
                        <ArrowRight size={15} aria-hidden="true" className="cx-alert-go" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </AsyncSection>
          </div>
        </section>
      </div>

      <section className="card cx-card">
        <header className="card-header">
          <h2 className="card-title">Recent bookings</h2>
          <div className="spacer" />
          <Link className="small cx-link" to="/console/bookings">
            All bookings <ArrowRight size={13} aria-hidden="true" />
          </Link>
        </header>
        <AsyncSection isEmpty={!(data?.recentBookings ?? []).length} empty={<EmptyState title="No bookings on this date" />}>
          <div className="cx-table-scroll">
            <table className="table cx-table">
              <thead>
                <tr>
                  <th scope="col">PNR</th>
                  <th scope="col">Train</th>
                  <th scope="col">Journey</th>
                  <th scope="col">Class</th>
                  <th scope="col">Seats</th>
                  <th scope="col" className="text-right">Amount</th>
                  <th scope="col">Status</th>
                  <th scope="col">Booked</th>
                </tr>
              </thead>
              <tbody>
                {(data?.recentBookings ?? []).map((booking) => (
                  <tr key={booking.id} className={`cx-row${changedBookings.has(booking.id) ? ' is-updated' : ''}`} tabIndex={0} onClick={() => openBooking(booking.pnr)} onKeyDown={(e) => e.key === 'Enter' && openBooking(booking.pnr)}>
                    <td className="mono">{booking.pnr}</td>
                    <td>
                      <span className="cx-cell-strong">{booking.trainNumber}</span>
                      <span className="cx-cell-sub">{booking.trainName}</span>
                    </td>
                    <td>
                      <span className="cx-cell-strong mono">
                        {booking.from} → {booking.to}
                      </span>
                      <span className="cx-cell-sub">{formatDate(booking.journeyDate)}</span>
                    </td>
                    <td className="mono">{booking.classCode}</td>
                    <td>
                      <SeatSplit cnf={booking.cnf} rac={booking.rac} wl={booking.wl} />
                    </td>
                    <td className="mono text-right">{formatCurrency(booking.amount)}</td>
                    <td>
                      <StatusPill value={booking.status} />
                    </td>
                    <td className="small muted nowrap">{relativeTime(booking.bookedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </AsyncSection>
      </section>
    </div>
  );
}
