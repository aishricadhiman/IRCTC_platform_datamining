import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ClipboardCheck, CircleCheck, TrainFront } from 'lucide-react';
import { adminTrainsApi } from '../../shared/api/adminServices';
import { useApi } from '../../shared/hooks/useApi';
import { useChangedKeys, useDebouncedCallback, useLiveNotices } from '../../shared/live/useLive';
import ConfirmDialog from '../components/ConfirmDialog';
import { BlockSkeleton, ErrorState } from '../components/DataStates';
import GuardedButton, { GuardNote } from '../components/GuardedButton';
import { SegmentedControl } from '../components/Filters';
import { formatDate, formatPct } from '../consoleUtils';
import { useConsole } from '../ConsoleContext';

const QUOTA_LABEL = { GN: 'General', TQ: 'Tatkal', LD: 'Ladies', SS: 'Senior citizen', PT: 'Premium Tatkal', HP: 'Divyangjan', PQ: 'Pooled quota', RS: 'Road-side quota' };
// Remote-location buckets are per station: RL-KOTA → "Remote location (KOTA)".
const quotaLabel = (row) => (row.quota.startsWith('RL-') ? `Remote location (${row.quota.slice(3)})` : QUOTA_LABEL[row.quota] ?? row.quotaLabel ?? row.quota);

// One inline-editable number. Saves on Enter or blur, updates the table
// immediately and rolls back if the API rejects the change.
function InventoryCell({ value, min = 0, disabled, onSave, label }) {
  const [draft, setDraft] = useState(String(value ?? 0));
  const [saving, setSaving] = useState(false);
  useEffect(() => setDraft(String(value ?? 0)), [value]);

  const commit = async () => {
    const next = Number(draft);
    if (!Number.isFinite(next) || next === Number(value)) {
      setDraft(String(value ?? 0));
      return;
    }
    setSaving(true);
    const ok = await onSave(next);
    setSaving(false);
    if (!ok) setDraft(String(value ?? 0));
  };

  return (
    <input
      className={`cx-inv-input mono${saving ? ' is-saving' : ''}`}
      value={draft}
      inputMode="numeric"
      aria-label={label}
      disabled={disabled || saving}
      onChange={(event) => setDraft(event.target.value.replace(/\D/g, ''))}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
        if (event.key === 'Escape') setDraft(String(value ?? 0));
      }}
      min={min}
    />
  );
}

export default function TrainDetailPage() {
  const { number } = useParams();
  const { can, toast } = useConsole();
  const { data, loading, error, reload, setData } = useApi((signal) => adminTrainsApi.get(number, signal), [number]);
  const [activeDate, setActiveDate] = useState('');
  const [chartOpen, setChartOpen] = useState(false);
  const [chartBusy, setChartBusy] = useState(false);
  const [chartResult, setChartResult] = useState(null);

  const dates = data?.upcomingDates ?? [];
  useEffect(() => {
    if (dates.length && !dates.includes(activeDate)) setActiveDate(dates[0]);
  }, [dates, activeDate]);

  const rows = useMemo(
    () => (data?.inventory ?? []).filter((row) => row.date === activeDate),
    [data?.inventory, activeDate],
  );

  const totals = rows.reduce(
    (acc, row) => ({ total: acc.total + row.total, booked: acc.booked + row.booked, wl: acc.wl + (row.wl ?? 0) }),
    { total: 0, booked: 0, wl: 0 },
  );

  // Bookings, cancellations and other staff's edits on this train refresh the
  // grid in place; the quota rows that moved are highlighted.
  const armed = useRef(false);
  const refetch = useDebouncedCallback(() => {
    armed.current = true;
    reload();
  }, 500);
  useLiveNotices((notice) => {
    const thisTrain = notice.trainNumber === number;
    if ((thisTrain && (notice.type === 'seats' || notice.type === 'train')) || notice.type === 'resync') refetch();
  });
  const changedRows = useChangedKeys(
    rows,
    (row) => `${row.classCode}|${row.quota}`,
    (row) => `${row.total}|${row.booked}|${row.available}|${row.wl}|${row.racTotal}|${row.wlLimit}`,
    { armed },
  );

  const saveInventory = async (row, patch) => {
    const key = (r) => `${r.date}|${r.classCode}|${r.quota}`;
    const before = data.inventory;
    // Optimistic: the grid reflects the new number before the request lands.
    setData((current) => ({
      ...current,
      inventory: current.inventory.map((r) =>
        key(r) === key(row)
          ? { ...r, ...patch, racTotal: patch.racSeats ?? r.racTotal, available: Math.max(0, (patch.total ?? r.total) - r.booked) }
          : r,
      ),
    }));
    try {
      const saved = await adminTrainsApi.updateInventory(number, {
        date: row.date,
        classCode: row.classCode,
        quota: row.quota,
        total: patch.total ?? row.total,
        racSeats: patch.racSeats ?? row.racTotal ?? row.racSeats,
        wlLimit: patch.wlLimit ?? row.wlLimit,
      });
      setData((current) => ({
        ...current,
        inventory: current.inventory.map((r) => (key(r) === key(row) ? { ...r, ...saved } : r)),
      }));
      toast.success(`${row.classCode}/${row.quota} on ${formatDate(row.date, 'dayMonth')} updated`);
      return true;
    } catch (err) {
      setData((current) => ({ ...current, inventory: before })); // roll back
      toast.error(err.message ?? 'Inventory update rejected');
      return false;
    }
  };

  const setStatus = async (status) => {
    const before = data.train.status;
    setData((current) => ({ ...current, train: { ...current.train, status } }));
    try {
      await adminTrainsApi.update(number, { status });
      toast.success(`Train ${number} marked ${status}`);
    } catch (err) {
      setData((current) => ({ ...current, train: { ...current.train, status: before } }));
      toast.error(err.message ?? 'Could not change the train status');
    }
  };

  const prepareChart = async () => {
    setChartBusy(true);
    try {
      const result = await adminTrainsApi.prepareChart(number, activeDate);
      setChartResult({ ...result, date: activeDate });
      toast.success(`Chart prepared for ${formatDate(activeDate, 'irctc')}`);
      setChartOpen(false);
      reload();
    } catch (err) {
      toast.error(err.message ?? 'Chart preparation failed');
    } finally {
      setChartBusy(false);
    }
  };

  if (loading && !data) return <div className="cx-page"><BlockSkeleton height={420} label="Loading train" /></div>;
  if (error) return <div className="cx-page"><ErrorState error={error} onRetry={reload} title={`Could not load train ${number}`} /></div>;

  const train = data?.train ?? {};
  const charted = rows.some((row) => row.charted);

  return (
    <div className="cx-page stack">
      <div className="cx-detail-head">
        <Link to="/console/trains" className="cx-back">
          <ArrowLeft size={15} aria-hidden="true" /> All trains
        </Link>
        <div className="cx-detail-title">
          <span className="cx-detail-icon" aria-hidden="true">
            <TrainFront size={20} />
          </span>
          <div>
            <h2>
              <span className="mono">{train.number}</span> {train.name}
            </h2>
            <p className="small muted">
              {train.fromName ?? train.from} → {train.toName ?? train.to} · {train.typeLabel ?? train.type} · {train.distanceKm} km ·
              departs <span className="mono">{train.departure}</span>
            </p>
          </div>
        </div>
        <div className="spacer" />
        <div className="cx-detail-actions">
          <label className="cx-inline-field">
            <span className="cx-inline-label">Train status</span>
            <select
              className="select cx-select-sm"
              value={train.status ?? 'RUNNING'}
              disabled={!can('train.edit')}
              title={can('train.edit') ? undefined : 'Admins only'}
              onChange={(event) => setStatus(event.target.value)}
            >
              {['RUNNING', 'CANCELLED', 'DIVERTED'].map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setChartOpen(true)} disabled={!activeDate}>
            <ClipboardCheck size={15} aria-hidden="true" /> Prepare chart
          </button>
        </div>
      </div>

      {chartResult && (
        <div className="cx-result-banner" role="status">
          <CircleCheck size={17} aria-hidden="true" />
          <p>
            Chart prepared for <strong>{formatDate(chartResult.date, 'long')}</strong> — promoted{' '}
            <strong className="mono">{chartResult.promoted?.racToCnf ?? 0}</strong> RAC → CNF and{' '}
            <strong className="mono">{chartResult.promoted?.wlToRac ?? 0}</strong> WL → RAC.{' '}
            <strong className="mono">{chartResult.droppedWl ?? 0}</strong> waitlisted passengers were dropped and will be refunded.
          </p>
          <button type="button" className="btn btn-link small" onClick={() => setChartResult(null)}>
            Dismiss
          </button>
        </div>
      )}

      <div className="cx-grid cx-grid-1-2">
        <section className="card cx-card">
          <header className="card-header">
            <h3 className="card-title">Schedule</h3>
            <div className="spacer" />
            <span className="small muted">{(data?.schedule ?? []).length} halts</span>
          </header>
          <div className="cx-table-scroll cx-schedule-scroll">
            <table className="table cx-table cx-table-dense">
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">Station</th>
                  <th scope="col">Arr</th>
                  <th scope="col">Dep</th>
                  <th scope="col">Halt</th>
                  <th scope="col" className="text-right">Km</th>
                </tr>
              </thead>
              <tbody>
                {(data?.schedule ?? []).map((halt) => (
                  <tr key={`${halt.code}-${halt.seq ?? halt.stop}`}>
                    <td className="mono muted">{halt.seq ?? halt.stop}</td>
                    <td>
                      <span className="cx-cell-strong mono">{halt.code}</span>
                      <span className="cx-cell-sub">{halt.name}</span>
                    </td>
                    <td className="mono">{halt.arrival ?? '--'}</td>
                    <td className="mono">{halt.departure ?? '--'}</td>
                    <td className="mono muted">{halt.haltMinutes ? `${halt.haltMinutes}m` : '--'}</td>
                    <td className="mono text-right">{halt.distance ?? halt.distanceKm}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card cx-card">
          <header className="card-header cx-inventory-head">
            <h3 className="card-title">Inventory</h3>
            <SegmentedControl
              label="Departure date"
              value={activeDate}
              onChange={setActiveDate}
              options={dates.map((date) => ({ value: date, label: formatDate(date, 'dayMonth') }))}
            />
            <div className="spacer" />
            {charted && <span className="badge badge-info">Charted</span>}
          </header>
          <div className="card-body cx-inventory-body">
            <div className="cx-inv-summary">
              <span>
                <strong className="mono">{totals.booked}</strong> booked of <strong className="mono">{totals.total}</strong> berths
              </span>
              <span className="muted">·</span>
              <span>
                <strong className="mono">{formatPct(totals.total ? (totals.booked / totals.total) * 100 : 0, 1)}</strong> occupancy
              </span>
              <span className="muted">·</span>
              <span>
                <strong className="mono">{totals.wl}</strong> waitlisted
              </span>
            </div>
            <GuardNote capability="inventory.edit" />
            <div className="cx-table-scroll">
              <table className="table cx-table cx-table-dense cx-inv-table">
                <thead>
                  <tr>
                    <th scope="col">Class</th>
                    <th scope="col">Quota</th>
                    <th scope="col" className="text-right">Total</th>
                    <th scope="col" className="text-right">Booked</th>
                    <th scope="col" className="text-right">Available</th>
                    <th scope="col" className="text-right">RAC seats</th>
                    <th scope="col" className="text-right">WL limit</th>
                    <th scope="col" className="text-right">In WL</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={`${row.classCode}-${row.quota}`} className={changedRows.has(`${row.classCode}|${row.quota}`) ? 'is-updated' : undefined}>
                      <td className="mono cx-cell-strong">{row.classCode}</td>
                      <td>
                        <span className="cx-cell-strong mono">{row.quota}</span>
                        <span className="cx-cell-sub">{quotaLabel(row)}</span>
                      </td>
                      <td className="text-right">
                        <InventoryCell
                          value={row.total}
                          min={row.booked}
                          disabled={!can('inventory.edit')}
                          label={`Total berths for ${row.classCode} ${row.quota}`}
                          onSave={(next) => saveInventory(row, { total: next })}
                        />
                      </td>
                      <td className="mono text-right">{row.booked}</td>
                      <td className={`mono text-right ${row.available === 0 ? 'cx-zero' : ''}`}>{row.available ?? Math.max(0, row.total - row.booked)}</td>
                      <td className="text-right">
                        <InventoryCell
                          value={row.racTotal ?? row.racSeats ?? 0}
                          disabled={!can('inventory.edit')}
                          label={`RAC seats for ${row.classCode} ${row.quota}`}
                          onSave={(next) => saveInventory(row, { racSeats: next })}
                        />
                      </td>
                      <td className="text-right">
                        <InventoryCell
                          value={row.wlLimit ?? 0}
                          disabled={!can('inventory.edit')}
                          label={`Waitlist limit for ${row.classCode} ${row.quota}`}
                          onSave={(next) => saveInventory(row, { wlLimit: next })}
                        />
                      </td>
                      <td className="mono text-right">{row.wl ?? 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={chartOpen}
        tone="primary"
        title={`Prepare the chart for ${formatDate(activeDate ?? '', 'long')}?`}
        intro={`${train.number} ${train.name}`}
        confirmLabel="Prepare chart"
        busy={chartBusy}
        onCancel={() => setChartOpen(false)}
        onConfirm={prepareChart}
      >
        <ul className="cx-consequence">
          <li>
            <span>RAC passengers</span>
            <strong>promoted to confirmed where berths freed up</strong>
          </li>
          <li>
            <span>Waitlisted passengers</span>
            <strong>promoted to RAC, or dropped and refunded</strong>
          </li>
          <li className="cx-consequence-total">
            <span>Inventory for this date</span>
            <strong>locked — quotas can no longer be edited</strong>
          </li>
        </ul>
        <p className="cx-consequence-note">This cannot be undone from the console. It is recorded in the audit log.</p>
      </ConfirmDialog>
    </div>
  );
}
