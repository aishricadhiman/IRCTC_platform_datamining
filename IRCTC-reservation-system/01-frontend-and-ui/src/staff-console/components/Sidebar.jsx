import { NavLink } from 'react-router-dom';
import {
  Banknote,
  BellRing,
  ChartNoAxesColumn,
  LayoutDashboard,
  LogOut,
  ScrollText,
  TicketCheck,
  TrainFront,
  Users,
} from 'lucide-react';
import { useConsole } from '../ConsoleContext';
import Logo from '../../shared/layout/Logo';

const GROUPS = [
  {
    label: 'Today',
    items: [{ to: '', end: true, label: 'Overview', icon: LayoutDashboard }],
  },
  {
    label: 'Counter',
    items: [
      { to: 'bookings', label: 'Bookings', icon: TicketCheck },
      { to: 'trains', label: 'Trains & inventory', icon: TrainFront },
      { to: 'payments', label: 'Payments', icon: Banknote },
    ],
  },
  {
    label: 'People',
    items: [{ to: 'users', label: 'Users', icon: Users }],
  },
  {
    label: 'Insight',
    items: [
      { to: 'reports', label: 'Reports', icon: ChartNoAxesColumn },
      { to: 'audit', label: 'Audit log', icon: ScrollText },
    ],
  },
  {
    label: 'Content',
    items: [{ to: 'announcements', label: 'Announcements', icon: BellRing }],
  },
];

export default function Sidebar() {
  const { user, role, logout, path } = useConsole();
  const initials = (user?.fullName ?? user?.username ?? 'SC')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  return (
    <aside className="cx-sidebar">
      <div className="cx-brand">
        <Logo compact />
        <span className="cx-brand-text">Staff console</span>
      </div>

      <nav className="cx-nav" aria-label="Console sections">
        {GROUPS.map((group) => (
          <div className="cx-nav-group" key={group.label}>
            <p className="cx-nav-label">{group.label}</p>
            {group.items.map((item) => (
              <NavLink
                key={item.label}
                to={path(item.to)}
                end={item.end}
                className={({ isActive }) => `cx-nav-link${isActive ? ' is-active' : ''}`}
              >
                <item.icon size={17} aria-hidden="true" />
                <span>{item.label}</span>
              </NavLink>
            ))}
          </div>
        ))}
      </nav>

      <div className="cx-user">
        <span className="cx-avatar" aria-hidden="true">
          {initials}
        </span>
        <span className="cx-user-text">
          <strong>{user?.fullName ?? user?.username}</strong>
          <span className="cx-role">{role === 'admin' ? 'Administrator' : 'Counter staff'}</span>
        </span>
        <button type="button" className="cx-icon-btn" onClick={() => logout?.()} aria-label="Sign out of the console">
          <LogOut size={16} />
        </button>
      </div>
    </aside>
  );
}
