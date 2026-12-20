import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Ban, ShieldCheck } from 'lucide-react';
import { adminUsersApi } from '../../shared/api/adminServices';
import { useApi } from '../../shared/hooks/useApi';
import { compactCurrency, formatCurrency, formatDate, relativeTime } from '../consoleUtils';
import ConfirmDialog from './ConfirmDialog';
import Drawer from './Drawer';
import { BlockSkeleton, EmptyState, ErrorState } from './DataStates';
import GuardedButton from './GuardedButton';
import StatusPill from './StatusPill';
import { useConsole } from '../ConsoleContext';

export default function UserDrawer({ userId, open, onClose, onChanged }) {
  const { can, toast } = useConsole();
  const { data, loading, error, reload } = useApi((signal) => adminUsersApi.get(userId, signal), [userId], {
    enabled: Boolean(userId && open),
  });
  const [note, setNote] = useState('');
  const [confirm, setConfirm] = useState(null); // 'block' | 'unblock'
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setNote('');
    setConfirm(null);
  }, [userId]);

  const user = data?.user ?? {};
  const stats = data?.stats ?? {};
  const blocked = user.status === 'BLOCKED';

  const applyStatus = async () => {
    setBusy(true);
    try {
      await adminUsersApi.update(userId, { status: blocked ? 'ACTIVE' : 'BLOCKED', note: note.trim() });
      toast.success(blocked ? `@${user.username} unblocked` : `@${user.username} blocked`);
      setConfirm(null);
      setNote('');
      reload();
      onChanged?.();
    } catch (err) {
      toast.error(err.message ?? 'Could not change the account status');
    } finally {
      setBusy(false);
    }
  };

  const changeRole = async (role) => {
    try {
      await adminUsersApi.update(userId, { role });
      toast.success(`@${user.username} is now ${role}`);
      reload();
      onChanged?.();
    } catch (err) {
      toast.error(err.message ?? 'Could not change the role');
    }
  };

  return (
    <>
      <Drawer
        open={open}
        onClose={onClose}
        width={540}
        eyebrow="User account"
        title={user.fullName ?? 'Loading'}
        subtitle={user.username ? `@${user.username} · joined ${formatDate((user.createdAt ?? '').slice(0, 10), 'irctc')}` : undefined}
        actions={
          data && (
            <>
              <span className={`badge ${blocked ? 'badge-danger' : 'badge-success'}`}>{user.status}</span>
              <span className="badge badge-neutral">{user.role}</span>
              <div className="spacer" />
              <button
                type="button"
                className={`btn btn-sm ${blocked ? 'btn-outline' : 'btn-danger'}`}
                onClick={() => setConfirm(blocked ? 'unblock' : 'block')}
              >
                {blocked ? <ShieldCheck size={14} aria-hidden="true" /> : <Ban size={14} aria-hidden="true" />}
                {blocked ? 'Unblock' : 'Block account'}
              </button>
            </>
          )
        }
      >
        {loading && !data && <BlockSkeleton height={260} label="Loading user" />}
        {error && <ErrorState error={error} onRetry={reload} title="Could not load this user" />}
        {data && (
          <div className="stack cx-drawer-stack">
            <section className="cx-drawer-section">
              <h3 className="cx-drawer-h3">Lifetime</h3>
              <div className="cx-stat-row">
                <div>
                  <p className="eyebrow">Bookings</p>
                  <p className="mono cx-stat-value">{stats.bookings ?? 0}</p>
                </div>
                <div>
                  <p className="eyebrow">Spent</p>
                  <p className="mono cx-stat-value">{compactCurrency(stats.spent)}</p>
                </div>
                <div>
                  <p className="eyebrow">Cancelled</p>
                  <p className="mono cx-stat-value">{stats.cancelled ?? 0}</p>
                </div>
                <div>
                  <p className="eyebrow">Passengers</p>
                  <p className="mono cx-stat-value">{stats.passengers ?? '--'}</p>
                </div>
              </div>
            </section>

            <section className="cx-drawer-section">
              <h3 className="cx-drawer-h3">Profile</h3>
              <div className="cx-kv">
                <div>
                  <dt>Email</dt>
                  <dd className="cx-ellipsis">{user.email}</dd>
                </div>
                <div>
                  <dt>Mobile</dt>
                  <dd className="mono">{user.mobile}</dd>
                </div>
                <div>
                  <dt>Date of birth</dt>
                  <dd className="mono">{user.dob ?? '--'}</dd>
                </div>
                <div>
                  <dt>City</dt>
                  <dd>{user.address?.city ?? '--'}</dd>
                </div>
              </div>
              <div className="cx-role-row">
                <label className="cx-inline-field">
                  <span className="cx-inline-label">Role</span>
                  <select
                    className="select cx-select-sm"
                    value={user.role ?? 'passenger'}
                    disabled={!can('user.role')}
                    onChange={(event) => changeRole(event.target.value)}
                  >
                    {['passenger', 'staff', 'admin'].map((role) => (
                      <option key={role} value={role}>
                        {role}
                      </option>
                    ))}
                  </select>
                </label>
                {!can('user.role') && <span className="small muted">Only an admin can change roles.</span>}
              </div>
              {(user.staffNote ?? user.note) && <p className="cx-note-box">Last note: {user.staffNote ?? user.note}</p>}
            </section>

            {(data.masterPassengers ?? []).length > 0 && (
              <section className="cx-drawer-section">
                <h3 className="cx-drawer-h3">Saved passengers</h3>
                <ul className="cx-pax-list">
                  {data.masterPassengers.map((passenger) => (
                    <li key={passenger.id}>
                      <span className="cx-cell-strong">{passenger.name}</span>
                      <span className="small muted mono">
                        {passenger.age} · {passenger.gender} · {passenger.berthPreference}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className="cx-drawer-section">
              <h3 className="cx-drawer-h3">Recent bookings</h3>
              {(data.bookings ?? []).length === 0 ? (
                <EmptyState title="No bookings yet" hint="This account has never completed a reservation." />
              ) : (
                <table className="table cx-mini-table">
                  <thead>
                    <tr>
                      <th scope="col">PNR</th>
                      <th scope="col">Journey</th>
                      <th scope="col">Status</th>
                      <th scope="col" className="text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.bookings.map((booking) => (
                      <tr key={booking.id}>
                        <td>
                          <Link className="mono cx-link" to={`/console/bookings?b=${booking.pnr}`}>
                            {booking.pnr}
                          </Link>
                          <span className="cx-cell-sub">{relativeTime(booking.bookedAt)}</span>
                        </td>
                        <td>
                          <span className="cx-cell-strong mono">
                            {booking.from} → {booking.to}
                          </span>
                          <span className="cx-cell-sub">{formatDate(booking.journeyDate)}</span>
                        </td>
                        <td>
                          <StatusPill value={booking.status} />
                        </td>
                        <td className="mono text-right">{formatCurrency(booking.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={Boolean(confirm)}
        tone={confirm === 'block' ? 'danger' : 'primary'}
        title={confirm === 'block' ? `Block @${user.username}?` : `Unblock @${user.username}?`}
        intro={user.fullName}
        confirmLabel={confirm === 'block' ? 'Block account' : 'Unblock account'}
        busy={busy}
        disabled={note.trim().length < 3}
        onCancel={() => setConfirm(null)}
        onConfirm={applyStatus}
      >
        <ul className="cx-consequence">
          <li>
            <span>Effect</span>
            <strong>
              {confirm === 'block'
                ? 'Every API call from this account fails with ACCOUNT_BLOCKED'
                : 'The account can sign in and book again immediately'}
            </strong>
          </li>
          <li>
            <span>Existing bookings</span>
            <strong>{stats.bookings ?? 0} bookings stay valid — tickets are not cancelled</strong>
          </li>
        </ul>
        <label className="field">
          <span className="field-label">
            Note <span className="required">*</span>
          </span>
          <textarea
            className="textarea"
            rows={2}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder={confirm === 'block' ? 'e.g. Repeated chargebacks reported by the gateway' : 'e.g. Identity verified at the counter'}
          />
          <span className="field-hint">Stored with the account and written to the audit log.</span>
        </label>
      </ConfirmDialog>
    </>
  );
}
