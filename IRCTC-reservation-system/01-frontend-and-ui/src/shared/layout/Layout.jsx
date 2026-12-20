import { useEffect, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Megaphone } from 'lucide-react';
import { announcementsApi } from '../api/services';
import { useLanguage } from '../context/LanguageContext';
import { useLiveNotices } from '../live/useLive';
import LoginModal from '../../passenger/03-sign-in/LoginModal';
import Footer from './Footer';
import Header from './Header';
import LanguageAlert from './LanguageAlert';

// Standing advisories that always follow the live notices on the home page.
const ALERTS = [
  'Reservations are open up to 60 days in advance, excluding the date of journey.',
  'Tatkal booking opens at 10:00 AM for AC classes and 11:00 AM for non-AC classes, one day before the journey.',
  'IRCTC never asks for your password, OTP or card PIN. Do not share them with anyone.',
  'Carry a valid photo identity card while travelling on an e-ticket.',
  'The first reservation chart is prepared about 8 hours before the scheduled departure.',
];

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [pathname]);
  return null;
}

// Live service notices, published by staff from the console (see docs/ADMIN_API.md).
// The list is fetched again the moment staff publish, edit or hide one; a notice
// that arrives while the page is open is marked new for a minute.
function useAnnouncements() {
  const [items, setItems] = useState([]);
  const [fresh, setFresh] = useState(() => new Set());
  const [version, setVersion] = useState(0);
  const known = useRef(null);

  useLiveNotices((notice) => {
    if (notice.type === 'announcements' || notice.type === 'resync') setVersion((v) => v + 1);
  });

  useEffect(() => {
    let alive = true;
    announcementsApi
      .list()
      .then((list) => {
        if (!alive || !Array.isArray(list)) return;
        if (known.current) {
          const added = list.filter((n) => !known.current.has(n.id)).map((n) => n.id);
          if (added.length) setFresh(new Set(added));
        }
        known.current = new Set(list.map((n) => n.id));
        setItems(list);
      })
      .catch(() => {
        /* the ticker falls back to the standing advisories */
      });
    return () => {
      alive = false;
    };
  }, [version]);

  useEffect(() => {
    if (!fresh.size) return undefined;
    const timer = setTimeout(() => setFresh(new Set()), 60_000);
    return () => clearTimeout(timer);
  }, [fresh]);

  return { items, fresh };
}

function AlertTicker({ notices, advisories, fresh }) {
  const { t, language } = useLanguage();
  const items = [
    ...notices.map((notice) => ({
      text: (language === 'hi' && notice.messageHi) || notice.message,
      critical: notice.severity === 'critical',
      fresh: fresh.has(notice.id),
    })),
    ...advisories.map((text) => ({ text: t(text), critical: false, fresh: false })),
  ].sort((a, b) => Number(b.fresh) - Number(a.fresh));
  if (!items.length) return null;

  return (
    <div className="alert-ticker" role="region" aria-label="Important alerts">
      <div className="container alert-ticker-inner">
        <span className="alert-ticker-label">
          <Megaphone size={15} aria-hidden="true" /> {t('ALERTS')}
        </span>
        <div className="alert-ticker-track">
          {/* A new key restarts the scroll with a notice that just arrived held in view for a moment. */}
          <div className="alert-ticker-items" key={[...fresh].join(',') || 'ticker'} style={fresh.size ? { animationDelay: '4s' } : undefined}>
            {[...items, ...items].map((item, i) => (
              <span
                key={i}
                aria-hidden={i >= items.length}
                className={[item.critical && 'is-critical', item.fresh && 'is-fresh'].filter(Boolean).join(' ') || undefined}
              >
                {item.fresh && <span className="ticker-new">{t('NEW')}</span>}
                {item.text}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Layout() {
  const { pathname } = useLocation();
  const { items: announcements, fresh } = useAnnouncements();
  const home = pathname === '/';
  // The home page carries every live notice plus the standing advisories; other
  // pages are interrupted only by disruptions.
  const notices = home ? announcements : announcements.filter((n) => n.severity === 'critical');

  return (
    <>
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <Header />
      {(home || notices.length > 0) && <AlertTicker notices={notices} advisories={home ? ALERTS : []} fresh={fresh} />}
      <main id="main-content">
        <Outlet />
      </main>
      <Footer />
      <LoginModal />
      <LanguageAlert />
      <ScrollToTop />
    </>
  );
}
