import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Bus,
  ChartLine,
  ClipboardCheck,
  ConciergeBell,
  Crown,
  FileText,
  Globe,
  Hotel,
  Image as ImageIcon,
  MountainSnow,
  Plane,
  TrainFront,
  TramFront,
  Umbrella,
} from 'lucide-react';
import SearchForm from './SearchForm';
import { useLanguage } from '../../shared/context/LanguageContext';
import { useDocumentTitle } from '../../shared/hooks/common';

const SERVICES = [
  { label: 'FLIGHTS', icon: Plane, to: '/services/flights' },
  { label: 'HOTELS', icon: Hotel, to: '/services/hotels' },
  { label: 'RAIL DRISHTI', icon: ChartLine, to: '/services/rail-drishti' },
  { label: 'E-CATERING', icon: ConciergeBell, to: '/services/e-catering' },
  { label: 'BUS', icon: Bus, to: '/services/buses' },
  { label: 'HOLIDAY PACKAGES', icon: Umbrella, to: '/services/holidays' },
  { label: 'TOURIST TRAIN', icon: TramFront, to: '/services/tourist-train' },
  { label: 'HILL RAILWAYS', icon: MountainSnow, to: '/services/hill-railways' },
  { label: 'CHARTER TRAIN', icon: TrainFront, to: '/services/charter-train' },
  { label: 'GALLERY', icon: ImageIcon, to: '/services/gallery' },
];

const HOLIDAYS = [
  {
    title: "Maharajas' Express",
    text: 'A luxury train through the palaces, forts and wildlife parks of Rajasthan and central India, with suites, fine dining and a butler for every carriage. Four itineraries run from October to April.',
    tone: 'royal',
    icon: Crown,
    to: '/services/maharajas-express',
  },
  {
    title: 'International Packages',
    text: 'Holidays to Thailand, Dubai, Sri Lanka, Singapore, Nepal, Bhutan, Europe and more, with flights, hotels, sightseeing, meals, visa charges and travel insurance included in one price.',
    tone: 'sea',
    icon: Globe,
    to: '/services/international-packages',
  },
  {
    title: 'Domestic Air Packages',
    text: 'Fly to Kashmir, Kerala, the North East, Ladakh or the Andaman Islands with flights, stays and guided sightseeing arranged together, for pilgrims and leisure travellers alike.',
    tone: 'sky',
    icon: Plane,
    to: '/services/domestic-air-packages',
  },
  {
    title: 'Bharat Gaurav Tourist Train',
    text: 'Theme-based tourist trains with AC III-Tier coaches covering pilgrimage and heritage circuits across the country, on trips of five to twenty days with meals and local transfers.',
    tone: 'heritage',
    icon: TrainFront,
    to: '/services/bharat-gaurav',
  },
  {
    title: 'Rail Tour Packages',
    text: 'Rail holidays with confirmed berths, sightseeing and meals to the Nilgiris, Darjeeling, Kullu-Manali, Kashmir, Madurai, Rameswaram and Tirupati. Land-only packages are also available.',
    tone: 'forest',
    icon: MountainSnow,
    to: '/services/rail-tour-packages',
  },
];

// Daylight scene behind the booking card: sky, overhead wires, a tree line and a
// modern chair-car train running along the track. Original artwork.
function HeroArt() {
  // Nine window bays; bays 1 and 5 are doors.
  const bays = Array.from({ length: 9 }, (_, i) => 986 + i * 58);
  const doors = [bays[1], bays[5]];
  const windows = bays.filter((x) => !doors.includes(x));
  const masts = [548, 1012, 1392];
  return (
    <svg className="hero-art" viewBox="0 0 1440 640" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="hero-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#86c1f2" />
          <stop offset="0.45" stopColor="#bcdffa" />
          <stop offset="0.72" stopColor="#e3f1fb" />
          <stop offset="1" stopColor="#f2f8fc" />
        </linearGradient>
        <linearGradient id="hero-grass" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7cb357" />
          <stop offset="1" stopColor="#3f7a2a" />
        </linearGradient>
        <linearGradient id="hero-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#e9eef5" />
        </linearGradient>
      </defs>

      <rect width="1440" height="640" fill="url(#hero-sky)" />

      {/* distant hills and tree line */}
      <path d="M0 470 C160 438 280 452 420 440 C560 428 700 456 860 442 C1020 428 1180 450 1440 436 L1440 520 L0 520Z" fill="#b7d0e2" />
      <path
        d="M0 488 q20 -24 40 -6 q18 -20 38 -2 q22 -26 44 -4 q16 -18 34 0 q24 -28 48 -2 q18 -16 36 2 q20 -22 40 -2 q22 -24 44 0 q16 -14 32 2 q24 -26 48 -2 q20 -18 40 0 q18 -22 36 -2 q22 -20 44 2 q20 -26 40 -4 q18 -16 36 2 q24 -24 48 0 q16 -18 32 0 q22 -22 44 -2 q20 -20 40 2 q18 -24 36 -4 q22 -18 44 2 q20 -22 40 0 q24 -26 48 -2 q16 -16 32 2 q22 -24 44 -2 q20 -18 40 2 q18 -22 36 0 q24 -20 48 0 q20 -26 40 -2 q18 -16 36 2 q22 -24 44 0 q16 -18 32 0 q24 -22 48 0 L1440 530 L0 530Z"
        fill="#44753a"
      />

      {/* overhead line masts and wires */}
      <g stroke="#6f7c89" strokeLinecap="round">
        {masts.map((x) => (
          <g key={x}>
            <line x1={x} y1="236" x2={x} y2="522" strokeWidth="7" />
            <line x1={x} y1="258" x2={x + 150} y2="252" strokeWidth="3" />
            <line x1={x} y1="286" x2={x + 120} y2="280" strokeWidth="2" />
          </g>
        ))}
      </g>
      <path d="M0 250 Q360 262 720 252 T1440 252" fill="none" stroke="#4b5563" strokeWidth="1.6" />
      <path d="M0 278 Q360 290 720 280 T1440 280" fill="none" stroke="#4b5563" strokeWidth="1.2" />

      {/* track */}
      <path d="M0 518 L1440 518 L1440 552 L0 552Z" fill="#9d9488" />
      <path d="M0 526 L1440 526" stroke="#4a4a4a" strokeWidth="3" />
      <path d="M0 542 L1440 542" stroke="#5a5a5a" strokeWidth="2" />
      <rect y="552" width="1440" height="88" fill="url(#hero-grass)" />
      <g fill="#8fc46a" opacity="0.5">
        {Array.from({ length: 36 }, (_, i) => (
          <ellipse key={i} cx={i * 41 + (i % 3) * 9} cy={566 + (i % 4) * 14} rx="16" ry="3" />
        ))}
      </g>

      {/* train: nose to the left, carriages running off to the right */}
      <ellipse cx="1150" cy="530" rx="420" ry="10" fill="#000" opacity="0.18" />
      <path d="M1500 404 L932 404 C872 406 818 444 786 488 C776 502 781 518 802 520 L1500 520Z" fill="url(#hero-body)" stroke="#c4cfdd" strokeWidth="1.5" />
      <path d="M936 404 L1500 404 L1500 411 L926 411Z" fill="#dfe6ef" />
      <path d="M934 412 C892 416 852 440 826 470 L904 470 C914 450 930 434 952 426Z" fill="#1b2a4d" />
      <path d="M922 420 C892 428 868 444 850 462" stroke="#5b7bb5" strokeWidth="2" fill="none" opacity="0.7" />
      {windows.map((x) => (
        <rect key={x} x={x} y="428" width="44" height="24" rx="3" fill="#1f2d52" />
      ))}
      <rect x="960" y="458" width="540" height="6" fill="#2d58b8" />
      <path d="M800 520 C786 516 784 506 792 496 L1500 496 L1500 520Z" fill="#213d77" />
      <path d="M806 490 L1500 490 L1500 496 L796 496Z" fill="#fb792b" />
      <ellipse cx="809" cy="502" rx="8" ry="4" fill="#fff4c2" />
      {doors.map((x) => (
        <g key={x}>
          <rect x={x + 6} y="424" width="32" height="66" rx="3" fill="#e4eaf2" stroke="#b9c4d4" strokeWidth="2" />
          <rect x={x + 11} y="430" width="22" height="18" rx="2" fill="#1f2d52" />
        </g>
      ))}
      <line x1="1269" y1="406" x2="1269" y2="520" stroke="#c4cfdd" strokeWidth="2" />
      <rect x="840" y="520" width="660" height="9" fill="#2b2f36" />
      <g fill="#1f2328">
        {[872, 906, 1146, 1180, 1378, 1412].map((x) => (
          <circle key={x} cx={x} cy="531" r="9" />
        ))}
      </g>
    </svg>
  );
}

export default function HomePage() {
  useDocumentTitle('Book Train Tickets');
  const navigate = useNavigate();
  const { t } = useLanguage();

  return (
    <>
      <section className="hero">
        <HeroArt />
        <div className="hero-inner">
          <div className="book-ticket-card">
            <div className="book-ticket-tabs">
              <button type="button" className="book-ticket-tab" onClick={() => navigate('/pnr-status')}>
                <ClipboardCheck size={20} aria-hidden="true" /> {t('PNR STATUS')}
              </button>
              <button type="button" className="book-ticket-tab" onClick={() => navigate('/services/charts-vacancy')}>
                <FileText size={20} aria-hidden="true" /> {t('CHARTS / VACANCY')}
              </button>
            </div>
            <div className="book-ticket-panel">
              <h1 id="book-ticket-title" className="book-ticket-title">
                {t('BOOK TICKET')}
              </h1>
              <SearchForm variant="hero" />
            </div>
          </div>

          <div className="hero-copy">
            <p className="hero-headline">{t('INDIAN RAILWAYS')}</p>
            <p className="hero-values">
              <span>{t('Safety')}</span>
              <span>{t('Security')}</span>
              <span>{t('Punctuality')}</span>
            </p>
          </div>
        </div>
      </section>

      <section className="home-services" aria-labelledby="services-title">
        <h2 id="services-title" className="home-section-title">
          {t('Have you not found the right one?')}
          <br />
          {t('Find a service suitable for you here.')}
        </h2>
        <div className="service-grid">
          {SERVICES.map(({ label, icon: Icon, to }) => (
            <Link key={label} to={to} className="service-tile">
              <span className="service-icon">
                <Icon size={38} strokeWidth={1.25} aria-hidden="true" />
              </span>
              {t(label)}
            </Link>
          ))}
        </div>
      </section>

      <section className="home-holidays" aria-labelledby="holidays-title">
        <h2 id="holidays-title" className="home-section-title">
          {t('HOLIDAYS')}
        </h2>
        <div className="holiday-grid">
          {HOLIDAYS.map(({ title, text, tone, icon: Icon, to }) => (
            <article key={title} className="holiday-card">
              <div className={`holiday-art holiday-${tone}`} aria-hidden="true">
                <Icon size={72} strokeWidth={1.1} />
              </div>
              <div className="holiday-body">
                <h3>{t(title)}</h3>
                <p>{t(text)}</p>
                <Link to={to} className="holiday-more">
                  {t('Read More')} <ArrowRight size={15} strokeWidth={3} aria-hidden="true" />
                  <span className="visually-hidden"> about {title}</span>
                </Link>
              </div>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}
