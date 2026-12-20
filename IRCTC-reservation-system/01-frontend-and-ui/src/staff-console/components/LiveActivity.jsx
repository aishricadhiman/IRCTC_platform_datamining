import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Ban, BrainCircuit, CircleCheck, ClipboardCheck, CreditCard, Megaphone, Send, Ticket, TrainFront, UserCog, Wallet } from 'lucide-react';
import { adminLiveApi } from '../../shared/api/adminServices';
import { useNow } from '../../shared/hooks/common';
import LiveBadge from '../../shared/live/LiveBadge';
import { useDebouncedCallback, useLiveNotices, useLiveStatus } from '../../shared/live/useLive';
import { formatCurrency, relativeTime } from '../consoleUtils';

const STAFF_ACTIONS = {
  TRAIN_UPDATED: [TrainFront, 'Train updated'],
  INVENTORY_UPDATED: [TrainFront, 'Quota changed'],
  CHART_PREPARED: [ClipboardCheck, 'Chart prepared'],
  REFUND_SETTLED: [Wallet, 'Refund settled'],
  ANNOUNCEMENT_CREATED: [Megaphone, 'Announcement published'],
  ANNOUNCEMENT_UPDATED: [Megaphone, 'Announcement edited'],
  ANNOUNCEMENT_DELETED: [Megaphone, 'Announcement deleted'],
  USER_STATUS_CHANGED: [UserCog, 'Account status changed'],
  USER_ROLE_CHANGED: [UserCog, 'Role changed'],
  TICKET_RESENT: [Send, 'Ticket resent'],
  MODEL_RETRAINED: [BrainCircuit, 'Forecast model retrained'],
};

function describe(entry) {
  switch (entry.kind) {
    case 'booking.confirmed':
      return {
        icon: Ticket,
        tone: 'good',
        title: `New booking · PNR ${entry.pnr}`,
        detail: `${entry.trainNumber} ${entry.from} → ${entry.to} · ${entry.classCode} · ${entry.passengers} pax · ${formatCurrency(entry.amount)}`,
        who: entry.user?.fullName ?? (entry.user?.username ? `@${entry.user.username}` : 'Passenger'),
        to: `/console/bookings?q=${entry.pnr}`,
      };
    case 'booking.cancelled':
      return {
        icon: Ban,
        tone: 'bad',
        title: `Cancelled · PNR ${entry.pnr}`,
        detail: `Passenger ${(entry.passengerNos ?? []).join(', ')} · refund ${formatCurrency(entry.refundAmount ?? 0)}${entry.reason ? ` · “${entry.reason}”` : ''}`,
        who: entry.by === 'staff' ? `@${entry.actor?.username ?? 'staff'}` : 'by the passenger',
        to: `/console/bookings?q=${entry.pnr}`,
      };
    case 'payment.failed':
      return {
        icon: CreditCard,
        tone: 'warn',
        title: `Payment failed · ${formatCurrency(entry.amount ?? 0)}`,
        detail: `${entry.trainNumber} · ${entry.classCode}${entry.method ? ` · ${entry.method}` : ''}${entry.reason ? ` · ${entry.reason}` : ''}`,
        who: entry.user?.fullName ?? 'Passenger',
        to: '/console/payments?status=FAILED',
      };
    default: {
      const [icon, title] = STAFF_ACTIONS[entry.action] ?? [CircleCheck, (entry.action ?? 'Staff action').replaceAll('_', ' ')];
      const who = `@${entry.actor?.username ?? 'staff'}`;
      const status = entry.action === 'TRAIN_UPDATED' ? entry.meta?.status : null;
      if (status) {
        const train = String(entry.target ?? '').replace(/^train:/, '');
        const verb = { CANCELLED: 'Train cancelled', DIVERTED: 'Train diverted', RUNNING: 'Train reinstated' }[status.to] ?? title;
        return { icon, tone: status.to === 'RUNNING' ? 'good' : 'bad', title: verb, detail: `${train}: ${status.from} → ${status.to}`, who, to: `/console/trains/${train}` };
      }
      return { icon, tone: 'info', title, detail: entry.summary, who, to: '/console/audit' };
    }
  }
}

// What passengers and staff are doing, as it happens: the newest events first.
// The stream says that something happened; the detail comes from
// /api/admin/live/activity with the staff token.
export default function LiveActivity({ limit = 4 }) {
  const [items, setItems] = useState([]);
  const [fresh, setFresh] = useState(() => new Set());
  const lastSeq = useRef(0);
  const status = useLiveStatus();
  useNow(15_000); // keeps "2 min ago" current

  const pull = async (fromScratch) => {
    try {
      const page = await adminLiveApi.activity({ since: fromScratch ? 0 : lastSeq.current, limit: fromScratch ? limit : 50 });
      if (fromScratch) {
        setItems(page.items.slice(0, limit));
      } else if (page.items.length) {
        setItems((current) => [...page.items, ...current.filter((c) => !page.items.some((i) => i.seq === c.seq))].slice(0, limit));
        setFresh(new Set(page.items.map((i) => i.seq)));
      }
      lastSeq.current = fromScratch ? page.seq : Math.max(lastSeq.current, page.seq);
    } catch {
      /* the strip keeps what it has; the next notice tries again */
    }
  };
  const pullNew = useDebouncedCallback(() => pull(false), 250);

  useEffect(() => {
    pull(true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useLiveNotices((notice) => {
    if (notice.type === 'activity' && notice.seq > lastSeq.current) pullNew();
    if (notice.type === 'resync') pull(true); // the API may have restarted: its sequence starts again
  });

  useEffect(() => {
    if (!fresh.size) return undefined;
    const timer = setTimeout(() => setFresh(new Set()), 4000);
    return () => clearTimeout(timer);
  }, [fresh]);

  return (
    <section className="card cx-card cx-live-card" aria-label="Live activity">
      <header className="card-header">
        <h2 className="card-title">Live activity</h2>
        <LiveBadge status={status} />
        <div className="spacer" />
        <Link className="small cx-link" to="/console/audit">
          Audit log <ArrowRight size={13} aria-hidden="true" />
        </Link>
      </header>
      {items.length === 0 ? (
        <p className="cx-live-empty small muted">Bookings, cancellations and staff actions appear here the moment they happen.</p>
      ) : (
        <ul className="cx-live-list">
          {items.map((entry) => {
            const view = describe(entry);
            const Icon = view.icon;
            return (
              <li key={entry.seq} className={fresh.has(entry.seq) ? 'is-new' : undefined}>
                <Link to={view.to} className={`cx-live-item cx-live-${view.tone}`}>
                  <span className="cx-live-icon" aria-hidden="true">
                    <Icon size={16} />
                  </span>
                  <span className="cx-live-text">
                    <strong>{view.title}</strong>
                    <span className="cx-live-detail">{view.detail}</span>
                    <span className="cx-live-meta">
                      {view.who} · {relativeTime(entry.at)}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
