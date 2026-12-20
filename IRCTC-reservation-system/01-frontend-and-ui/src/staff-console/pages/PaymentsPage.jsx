import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Banknote, Undo2 } from 'lucide-react';
import { adminPaymentsApi } from '../../shared/api/adminServices';
import { useApi } from '../../shared/hooks/useApi';
import { useChangedKeys, useDebouncedCallback, useLiveNotices } from '../../shared/live/useLive';
import ConfirmDialog from '../components/ConfirmDialog';
import { EmptyState, ErrorState, TableSkeleton } from '../components/DataStates';
import { FilterBar, SearchFilter, SelectFilter } from '../components/Filters';
import HBarChart from '../components/charts/HBarChart';
import Pagination from '../components/Pagination';
import StatusPill from '../components/StatusPill';
import { PAYMENT_METHODS, compactCurrency, formatCurrency, relativeTime, shortDateTime } from '../consoleUtils';
import { useQueryFilters } from '../hooks/useQueryFilters';
import { useConsole } from '../ConsoleContext';

const DEFAULTS = { q: '', status: '', method: '', from: '', to: '', page: 1, pageSize: 20 };
const STATUSES = ['INITIATED', 'PAID', 'FAILED', 'REFUNDED'];

export default function PaymentsPage() {
  const { toast } = useConsole();
  const { filters, setFilters, reset, activeCount } = useQueryFilters(DEFAULTS);
  const { q, status, method, from, to, page, pageSize } = filters;
  const [refundTarget, setRefundTarget] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const list = useApi(
    (signal) => adminPaymentsApi.list({ q, status, method, from, to, page, pageSize }, signal),
    [q, status, method, from, to, page, pageSize],
  );
  const summary = useApi((signal) => adminPaymentsApi.summary({ from, to }, signal), [from, to]);

  const items = list.data?.items ?? [];
  const totals = summary.data;

  // Collections, failures and refunds move with every booking and cancellation.
  const armed = useRef(false);
  const refetch = useDebouncedCallback(() => {
    armed.current = true;
    list.reload();
    summary.reload();
  }, 600);
  useLiveNotices((notice) => {
    if (page !== 1) return;
    if (notice.type === 'activity' || notice.type === 'resync') refetch();
  });
  const changedPayments = useChangedKeys(list.data?.items, (p) => p.id, (p) => `${p.status}|${p.refundAmount}|${p.refundStatus}`, { armed });
  const stale = list.loading && !armed.current;

  const settle = async () => {
    setBusy(true);
    try {
      await adminPaymentsApi.refund(refundTarget.id, { amount: refundTarget.refundAmount, note: note.trim() });
      toast.success(`Refund of ${formatCurrency(refundTarget.refundAmount)} marked settled`);
      setRefundTarget(null);
      setNote('');
      list.reload();
      summary.reload();
    } catch (err) {
      toast.error(err.message ?? 'Could not settle this refund');
    } finally {
      setBusy(false);
    }
  };

  const eligible = (payment) => Number(payment.refundAmount ?? 0) > 0 && payment.refundStatus !== 'SETTLED';

  return (
    <div className="cx-page stack">
      <div className="cx-kpi-grid cx-kpi-grid-4">
        <div className="cx-kpi">
          <p className="eyebrow">Collected</p>
          <p className="cx-kpi-value mono">{compactCurrency(totals?.collected)}</p>
          <p className="cx-kpi-foot"><span className="cx-kpi-note">gross, in range</span></p>
        </div>
        <div className="cx-kpi">
          <p className="eyebrow">Refunded</p>
          <p className="cx-kpi-value mono">{compactCurrency(totals?.refunded)}</p>
          <p className="cx-kpi-foot"><span className="cx-kpi-note">settled to passengers</span></p>
        </div>
        <div className="cx-kpi cx-kpi-accent">
          <p className="eyebrow">Net</p>
          <p className="cx-kpi-value mono">{compactCurrency(totals?.net)}</p>
          <p className="cx-kpi-foot"><span className="cx-kpi-note">collected − refunded</span></p>
        </div>
        <div className="cx-kpi">
          <p className="eyebrow">Failed</p>
          <p className="cx-kpi-value mono">{totals?.failedCount ?? '--'}</p>
          <p className="cx-kpi-foot">
            <span className="cx-kpi-note">
              {totals?.pendingRefunds ? `${compactCurrency(totals.pendingRefunds)} refunds pending` : 'transactions declined'}
            </span>
          </p>
        </div>
      </div>

      {totals?.byMethod?.length > 0 && (
        <section className="card cx-card">
          <header className="card-header">
            <h2 className="card-title">Collections by method</h2>
          </header>
          <div className="card-body cx-method-body">
            <HBarChart
              title="Collections by payment method"
              data={totals.byMethod.map((row) => ({ key: row.method, label: row.method, value: row.amount, count: row.count }))}
              valueFormat={compactCurrency}
              secondaryFormat={(row) => `${row.count} txn`}
              onRowClick={(row) => setFilters({ method: row.key })}
            />
          </div>
        </section>
      )}

      <FilterBar onReset={reset} activeCount={activeCount}>
        <SearchFilter value={q} onChange={(value) => setFilters({ q: value })} placeholder="PNR, payment id or gateway ref" label="Search payments" width={280} />
        <SelectFilter label="Status" value={status} onChange={(value) => setFilters({ status: value })} options={STATUSES} allLabel="Any status" />
        <SelectFilter label="Method" value={method} onChange={(value) => setFilters({ method: value })} options={PAYMENT_METHODS} allLabel="Any method" />
      </FilterBar>

      <section className="cx-table-card">
        {list.loading && !list.data && <TableSkeleton rows={10} columns={8} />}
        {list.error && <ErrorState error={list.error} onRetry={list.reload} title="Could not load payments" />}
        {!list.error && list.data && !items.length && (
          <EmptyState icon={Banknote} title="No transactions match" hint="Widen the date range in the top bar, or clear the method filter." />
        )}
        {!list.error && items.length > 0 && (
          <>
            <div className={`cx-table-scroll${stale ? ' is-stale' : ''}`}>
              <table className="table cx-table cx-table-dense">
                <thead>
                  <tr>
                    <th scope="col">Payment</th>
                    <th scope="col">PNR</th>
                    <th scope="col">Method</th>
                    <th scope="col">Status</th>
                    <th scope="col" className="text-right">Amount</th>
                    <th scope="col" className="text-right">Refund</th>
                    <th scope="col">Passenger</th>
                    <th scope="col">Created</th>
                    <th scope="col" className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((payment) => (
                    <tr key={payment.id} className={changedPayments.has(payment.id) ? 'is-updated' : undefined}>
                      <td>
                        <span className="cx-cell-strong mono">{payment.gatewayRef ?? payment.id}</span>
                        <span className="cx-cell-sub mono">{payment.id}</span>
                      </td>
                      <td>
                        <Link className="mono cx-link" to={`/console/bookings?b=${payment.pnr}`}>
                          {payment.pnr}
                        </Link>
                      </td>
                      <td className="mono">{payment.method}</td>
                      <td>
                        <StatusPill value={payment.status} kind="payment" />
                        {payment.failureReason && <span className="cx-cell-sub cx-ellipsis">{payment.failureReason}</span>}
                      </td>
                      <td className="mono text-right">{formatCurrency(payment.amount)}</td>
                      <td className="mono text-right">
                        {payment.refundAmount ? (
                          <>
                            {formatCurrency(payment.refundAmount)}
                            <span className={`cx-cell-sub ${payment.refundStatus === 'SETTLED' ? 'cx-settled' : 'cx-pending'}`}>
                              {(payment.refundStatus ?? 'pending').toLowerCase()}
                            </span>
                          </>
                        ) : (
                          <span className="muted">--</span>
                        )}
                      </td>
                      <td>
                        <span className="cx-cell-strong">{payment.user?.fullName}</span>
                        <span className="cx-cell-sub mono">@{payment.user?.username}</span>
                      </td>
                      <td className="small muted nowrap">{relativeTime(payment.createdAt)}</td>
                      <td className="text-right">
                        {eligible(payment) ? (
                          <button type="button" className="btn btn-outline btn-sm" onClick={() => setRefundTarget(payment)}>
                            <Undo2 size={14} aria-hidden="true" /> Settle refund
                          </button>
                        ) : (
                          <span className="muted small">--</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={list.data.page}
              pageSize={list.data.pageSize}
              total={list.data.total}
              totalPages={list.data.totalPages}
              onPage={(next) => setFilters({ page: next })}
              onPageSize={(size) => setFilters({ pageSize: size, page: 1 })}
            />
          </>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(refundTarget)}
        tone="primary"
        title={`Settle ${formatCurrency(refundTarget?.refundAmount ?? 0)} to the passenger?`}
        intro={refundTarget ? `PNR ${refundTarget.pnr} · ${refundTarget.method} · ${refundTarget.gatewayRef}` : ''}
        confirmLabel="Mark refund settled"
        busy={busy}
        disabled={note.trim().length < 3}
        onCancel={() => setRefundTarget(null)}
        onConfirm={settle}
      >
        <ul className="cx-consequence">
          <li>
            <span>Original payment</span>
            <strong className="mono">{formatCurrency(refundTarget?.amount ?? 0)}</strong>
          </li>
          <li>
            <span>Captured</span>
            <strong>{shortDateTime(refundTarget?.completedAt)}</strong>
          </li>
          <li className="cx-consequence-total">
            <span>Refund amount</span>
            <strong className="mono">{formatCurrency(refundTarget?.refundAmount ?? 0)}</strong>
          </li>
        </ul>
        <p className="cx-consequence-note">Money moves back to the original payment method. This cannot be reversed here.</p>
        <label className="field">
          <span className="field-label">
            Settlement note <span className="required">*</span>
          </span>
          <textarea className="textarea" rows={2} value={note} onChange={(event) => setNote(event.target.value)} placeholder="e.g. Batch NEFT 16-09, ref 88213" />
        </label>
      </ConfirmDialog>
    </div>
  );
}
