import { NavLink, Outlet } from 'react-router-dom';
import { KeyRound, Ticket, UserRound, Users } from 'lucide-react';
import { useAuth } from '../03-sign-in/AuthContext';
import { initials } from '../../shared/utils/format';

const LINKS = [
  { to: 'bookings', label: 'My Bookings', icon: Ticket },
  { to: 'master-list', label: 'Master List', icon: Users },
  { to: 'profile', label: 'My Profile', icon: UserRound },
  { to: 'change-password', label: 'Change Password', icon: KeyRound },
];

export default function AccountLayout() {
  const { user } = useAuth();
  return (
    <div className="container page account-page">
      <aside className="account-sidebar card">
        <div className="account-user">
          <span className="avatar" aria-hidden="true">{initials(user.fullName)}</span>
          <div>
            <strong>{user.fullName}</strong>
            <span className="muted small">User ID: {user.username}</span>
          </div>
        </div>
        <nav className="account-nav" aria-label="My account">
          {LINKS.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to}>
              <Icon size={18} aria-hidden="true" /> {label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <section className="account-content">
        <Outlet />
      </section>
    </div>
  );
}
