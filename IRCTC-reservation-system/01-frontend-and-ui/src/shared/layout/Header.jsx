import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, House, Menu, X } from 'lucide-react';
import { useAuth } from '../../passenger/03-sign-in/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { useNow } from '../hooks/common';
import LiveBadge from '../live/LiveBadge';
import { useLiveStatus } from '../live/useLive';
import { formatDate, nowIst } from '../utils/format';
import { LogoStack, RailwaysEmblem } from './Logo';

// Pages that belong to the TRAINS section, which the menu marks as current.
const TRAIN_PATHS = /^\/($|train-list|booking|pnr-status|train-schedule|train-running-status)/;

const NAV = [
  {
    label: 'TRAINS',
    current: (path) => TRAIN_PATHS.test(path),
    children: [
      { label: 'Book Ticket', to: '/' },
      { label: 'PNR Enquiry', to: '/pnr-status' },
      { label: 'Train Schedule', to: '/train-schedule' },
      { label: 'Track Your Train', to: '/train-running-status' },
      { label: 'Cancel Ticket', to: '/my-account/bookings' },
      { label: 'Booked Ticket History', to: '/my-account/bookings' },
      { label: 'Charts / Vacancy', to: '/services/charts-vacancy' },
    ],
  },
  { label: 'MEALS', to: '/services/e-catering' },
  { label: 'LOYALTY', to: '/services/loyalty', button: true },
  { label: 'E-WALLET', to: '/services/e-wallet', flagged: true },
  { label: 'ALERTS', to: '/services/alerts' },
  {
    label: 'OTHER SERVICES',
    children: [
      { label: 'Flights', to: '/services/flights' },
      { label: 'Hotels', to: '/services/hotels' },
      { label: 'Buses', to: '/services/buses' },
      { label: 'Holidays', to: '/services/holidays' },
      { label: 'Tourist Train', to: '/services/tourist-train' },
      { label: 'Hill Railways', to: '/services/hill-railways' },
      { label: 'Charter Train', to: '/services/charter-train' },
      { label: 'Rail Drishti', to: '/services/rail-drishti' },
      { label: 'Gallery', to: '/services/gallery' },
    ],
  },
  { label: 'CONTACT US', to: '/services/contact-us' },
];

const ACCOUNT_LINKS = [
  { label: 'My Bookings', to: '/my-account/bookings' },
  { label: 'Master List', to: '/my-account/master-list' },
  { label: 'My Profile', to: '/my-account/profile' },
  { label: 'Change Password', to: '/my-account/change-password' },
];

const isStaff = (user) => user?.role === 'admin' || user?.role === 'staff';

function accountLinks(user) {
  return isStaff(user) ? [...ACCOUNT_LINKS, { label: 'Staff Console', to: '/console' }] : ACCOUNT_LINKS;
}

function LiveClock() {
  useNow(1000);
  const { date, time } = nowIst();
  return (
    <span className="live-clock" aria-label="Current Indian Standard Time">
      {formatDate(date, 'irctc')} [{time}]
    </span>
  );
}

// Shown only while live updates are flowing; a passenger has nothing to do otherwise.
function HeaderLive() {
  const { t } = useLanguage();
  const status = useLiveStatus();
  if (status !== 'live') return null;
  return <LiveBadge status={status} label={t('Live')} className="header-live" />;
}

function FontScaleControls() {
  const [scale, setScale] = useState(() => document.documentElement.dataset.fontScale ?? 'normal');
  useEffect(() => {
    document.documentElement.dataset.fontScale = scale;
  }, [scale]);
  return (
    <span className="font-scale" role="group" aria-label="Text size">
      {[
        ['small', 'A-', 'Decrease text size'],
        ['normal', 'A', 'Normal text size'],
        ['large', 'A+', 'Increase text size'],
      ].map(([value, text, label]) => (
        <button key={value} type="button" aria-label={label} aria-pressed={scale === value} onClick={() => setScale(value)}>
          {text === 'A' ? 'A' : <>A<sup>{text.slice(1)}</sup></>}
        </button>
      ))}
    </span>
  );
}

// Shows the other language's name, IRCTC style: "हिंदी" while in English and vice versa.
function LanguageToggle({ className = 'util-link lang-toggle' }) {
  const { language, setLanguage } = useLanguage();
  const next = language === 'hi' ? 'en' : 'hi';
  return (
    <button
      type="button"
      className={className}
      lang={next}
      onClick={() => setLanguage(next)}
      aria-label={next === 'hi' ? 'Switch to Hindi' : 'Switch to English'}
    >
      {next === 'hi' ? 'हिंदी' : 'English'}
    </button>
  );
}

function useCloseOnOutsideClick(open, ref, close) {
  useEffect(() => {
    if (!open) return undefined;
    const onClick = (e) => !ref.current?.contains(e.target) && close();
    const onKey = (e) => e.key === 'Escape' && close();
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, ref, close]);
}

function NavDropdown({ label, links, current = false }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const location = useLocation();

  useEffect(() => setOpen(false), [location.pathname]);
  useCloseOnOutsideClick(open, ref, () => setOpen(false));

  return (
    <li className={`nav-item has-menu ${open ? 'open' : ''}`} ref={ref} onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button type="button" className={`nav-link ${current ? 'is-current' : ''}`} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {t(label)}
      </button>
      <ul className="nav-menu">
        {links.map((child) => (
          <li key={child.label}>
            <Link to={child.to}>{t(child.label)}</Link>
          </li>
        ))}
      </ul>
    </li>
  );
}

export default function Header() {
  const { user, openLogin, logout } = useAuth();
  const { t } = useLanguage();
  const toast = useToast();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => setMobileOpen(false), [pathname]);

  const onLogout = async () => {
    await logout();
    toast.success(t('You have been logged out successfully.'));
    navigate('/');
  };

  return (
    <header className="site-header">
      <div className="header-inner">
        <Link to="/" className="header-emblem" aria-label="Home">
          <RailwaysEmblem size={80} />
        </Link>

        <div className="header-center">
          <div className="utility-bar">
            {user && (
              <>
                <span className="welcome">
                  {t('Welcome')} <strong>{user.fullName}</strong>
                </span>
                <span className="util-sep" aria-hidden="true">|</span>
              </>
            )}
            <LiveClock />
            <HeaderLive />
            <span className="util-sep" aria-hidden="true">|</span>
            <FontScaleControls />
            <span className="util-sep" aria-hidden="true">|</span>
            <LanguageToggle />
          </div>

          <nav className="main-nav" aria-label="Main">
            <ul className="nav-list">
              <li className="nav-item">
                <Link to="/" className="nav-home" aria-label="Home">
                  <House size={18} aria-hidden="true" />
                </Link>
              </li>
              <li className="nav-item">
                {user ? (
                  <button type="button" className="nav-button" onClick={onLogout}>
                    {t('LOGOUT')}
                  </button>
                ) : (
                  <button type="button" className="nav-button" onClick={() => openLogin()}>
                    {t('LOGIN')} / {t('REGISTER')}
                  </button>
                )}
              </li>
              {user && <NavDropdown label="MY ACCOUNT" links={accountLinks(user)} current={pathname.startsWith('/my-account')} />}
              {NAV.map((item) =>
                item.children ? (
                  <NavDropdown key={item.label} label={item.label} links={item.children} current={item.current?.(pathname)} />
                ) : (
                  <li className="nav-item" key={item.label}>
                    <NavLink
                      className={({ isActive }) =>
                        [item.button ? 'nav-button is-wide' : 'nav-link', item.flagged && 'is-flagged', isActive && 'is-current']
                          .filter(Boolean)
                          .join(' ')
                      }
                      to={item.to}
                    >
                      {t(item.label)}
                    </NavLink>
                  </li>
                ),
              )}
            </ul>
          </nav>
        </div>

        <Link to="/" className="header-logo" aria-label="IRCTC home">
          <LogoStack size={56} />
        </Link>

        <button type="button" className="icon-button mobile-toggle" aria-label="Open menu" aria-expanded={mobileOpen} onClick={() => setMobileOpen((v) => !v)}>
          {mobileOpen ? <X size={26} /> : <Menu size={26} />}
        </button>
      </div>

      {mobileOpen && (
        <nav className="mobile-nav" aria-label="Mobile">
          <div className="mobile-nav-account">
            {user ? (
              <>
                <span>
                  {t('Welcome')} <strong>{user.fullName}</strong>
                </span>
                <button type="button" className="btn btn-secondary btn-sm" onClick={onLogout}>{t('LOGOUT')}</button>
              </>
            ) : (
              <>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => openLogin()}>{t('LOGIN')}</button>
                <Link className="btn btn-outline btn-sm" to="/register">{t('REGISTER')}</Link>
              </>
            )}
            <LanguageToggle />
          </div>
          {user && (
            <div className="mobile-nav-group">
              <span className="mobile-nav-heading">{t('MY ACCOUNT')}</span>
              {accountLinks(user).map((link) => (
                <Link key={link.label} to={link.to}>{t(link.label)}</Link>
              ))}
            </div>
          )}
          {NAV.map((item) =>
            item.children ? (
              <div className="mobile-nav-group" key={item.label}>
                <span className="mobile-nav-heading">{t(item.label)}</span>
                {item.children.map((child) => (
                  <Link key={child.label} to={child.to}>{t(child.label)}</Link>
                ))}
              </div>
            ) : (
              <Link key={item.label} className="mobile-nav-single" to={item.to}>{t(item.label)}</Link>
            ),
          )}
        </nav>
      )}
    </header>
  );
}
