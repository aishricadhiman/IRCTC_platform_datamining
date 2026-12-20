import { Link } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

// Five columns of expandable groups, as in the portal's footer. A group with
// `to` and no links is a plain link.
const COLUMNS = [
  [
    {
      title: 'IRCTC Trains',
      links: [
        ['Book Ticket', '/'],
        ['PNR Enquiry', '/pnr-status'],
        ['Train Schedule', '/train-schedule'],
        ['Booked Ticket History', '/my-account/bookings'],
        ['Charts / Vacancy', '/services/charts-vacancy'],
      ],
    },
    {
      title: 'General Information',
      links: [
        ['Refund Rules', '/services/refund-rules'],
        ['Policies', '/services/policies'],
        ['Person With Disability Facilities', '/services/divyangjan-facilities'],
      ],
    },
    {
      title: 'Important Information',
      links: [
        ['Tatkal Booking Timings', '/services/tatkal'],
        ['Chart Preparation', '/services/charts-vacancy'],
      ],
    },
    { title: 'Agents', links: [['Agent Login', '/services/agent-login'], ['For Newly Migrated Agents', '/services/newly-migrated-agents']] },
    { title: 'Enquiries', links: [['PNR Enquiry', '/pnr-status'], ['Train Schedule', '/train-schedule'], ['Contact Us', '/services/contact-us']] },
  ],
  [
    { title: 'How To', links: [['Book a Ticket', '/'], ['Cancel a Ticket', '/my-account/bookings'], ['Add Master List Passengers', '/my-account/master-list']] },
    { title: 'IRCTC Official App', links: [['IRCTC Rail Connect', '/services/mobile-app']] },
    { title: 'Advertise with us', links: [['Advertise with us', '/services/advertise']] },
    { title: 'Refund Rules', links: [['Cancellation and Refund Rules', '/services/refund-rules']] },
    { title: 'Person With Disability Facilities', links: [['Facilities', '/services/divyangjan-facilities']] },
  ],
  [
    { title: 'E-Wallet', links: [['IRCTC eWallet', '/services/e-wallet']] },
    { title: 'IRCTC Co-branded Card Benefits', links: [['Card Benefits', '/services/co-branded-card']] },
    { title: 'IRCTC-iPAY Payment Gateway', links: [['IRCTC-iPAY', '/services/ipay']] },
    { title: 'IRCTC Zone', links: [['IRCTC Zone', '/services/irctc-zone']] },
    { title: 'DMRC Ticket Booking at IRCTC', links: [['Metro Tickets', '/services/dmrc']] },
  ],
  [
    { title: 'For Newly Migrated Agents', links: [['Agent Registration', '/services/newly-migrated-agents']] },
    { title: 'Mobile Zone', links: [['Mobile Zone', '/services/mobile-zone']] },
    { title: 'Policies', links: [['Privacy Policy', '/services/policies'], ['Terms and Conditions', '/services/terms']] },
    { title: 'Ask Disha ChatBot', links: [['Ask Disha', '/services/ask-disha']] },
    { title: 'About us', links: [['About IRCTC', '/services/about-us']] },
  ],
  [
    { title: 'Help & Support', to: '/services/help-support' },
    { title: 'E-Pantry', links: [['E-Pantry', '/services/e-pantry']] },
  ],
];

// Simple brand glyphs (lucide no longer ships brand icons), on each network's colour.
const SOCIAL = [
  ['Facebook', '#3b5998', 'M14 8h3V4h-3c-2.8 0-4.5 1.8-4.5 4.6V11H7v4h2.5v9h4v-9h3l.5-4h-3.5V9c0-.6.4-1 1-1Z'],
  ['YouTube', '#ff0000', 'M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4a2.5 2.5 0 0 0-1.8 1.8C2 8.8 2 12 2 12s0 3.2.4 4.8a2.5 2.5 0 0 0 1.8 1.8c1.6.4 7.8.4 7.8.4s6.2 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8c.4-1.6.4-4.8.4-4.8s0-3.2-.4-4.8ZM10 15V9l5.2 3L10 15Z'],
  ['Instagram', '#3f5b7b', 'M8 3h8a5 5 0 0 1 5 5v8a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5V8a5 5 0 0 1 5-5Zm4 5a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm5.2-1.6a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 0 0 0-2.2Z'],
  ['LinkedIn', '#0a66c2', 'M4.5 3.5a2 2 0 1 1 0 4 2 2 0 0 1 0-4ZM3 9h3v12H3V9Zm6 0h2.9v1.7h.1c.4-.8 1.4-1.9 3.2-1.9 3.4 0 4 2.2 4 5.1V21h-3v-6.2c0-1.5 0-3.3-2-3.3s-2.3 1.6-2.3 3.2V21H9V9Z'],
  ['Telegram', '#2aa3df', 'M21.4 4.6 2.9 11.8c-1.3.5-1.2 1.3-.2 1.6l4.7 1.5 1.8 5.5c.2.6.5.8 1 .8.4 0 .6-.2.9-.5l2.3-2.2 4.8 3.5c.9.5 1.5.2 1.7-.8l3.1-14.6c.3-1.3-.5-1.9-1.6-1.2ZM9.8 14.6l8.3-5.3c.4-.2.7 0 .4.3l-6.8 6.2-.3 3.1-1.6-4.3Z'],
  ['Pinterest', '#cb2027', 'M12 2a10 10 0 0 0-3.6 19.3c-.1-.8-.2-2 0-2.9l1.2-5s-.3-.6-.3-1.5c0-1.4.8-2.5 1.8-2.5.9 0 1.3.7 1.3 1.5 0 .9-.6 2.2-.9 3.4-.2 1 .5 1.9 1.6 1.9 1.9 0 3.3-2 3.3-4.9 0-2.6-1.8-4.3-4.5-4.3-3 0-4.8 2.3-4.8 4.6 0 .9.3 1.9.8 2.4l.1.3-.3 1.2c0 .2-.2.3-.4.2-1.4-.7-2.2-2.7-2.2-4.3 0-3.5 2.5-6.7 7.3-6.7 3.8 0 6.8 2.7 6.8 6.4 0 3.8-2.4 6.9-5.8 6.9-1.1 0-2.2-.6-2.6-1.3l-.7 2.7c-.3 1-1 2.2-1.4 2.9A10 10 0 1 0 12 2Z'],
  ['X', '#4a9ef2', 'M4 4h4.6l4.3 6 5-6H20l-6.2 7.3L21 20h-4.6l-4.7-6.4L6.3 20H4.2l6.6-7.8L4 4Z'],
];

function FooterGroup({ group }) {
  const { t } = useLanguage();
  if (!group.links) {
    return (
      <Link className="footer-group-link" to={group.to}>
        {t(group.title)}
      </Link>
    );
  }
  return (
    <details className="footer-group">
      <summary>
        {t(group.title)}
        <ChevronDown size={13} aria-hidden="true" />
      </summary>
      <ul>
        {group.links.map(([label, to]) => (
          <li key={label}>
            <Link to={to}>{t(label)}</Link>
          </li>
        ))}
      </ul>
    </details>
  );
}

export default function Footer() {
  const { t } = useLanguage();
  const year = new Date().getFullYear();
  return (
    <footer className="site-footer">
      <div className="footer-social">
        <div className="container footer-social-inner">
          <span>{t('Get Connected with us on social networks')}</span>
          <div className="social-icons">
            {SOCIAL.map(([name, colour, path]) => (
              <a key={name} href="#top" style={{ background: colour }} aria-label={`${name} (demo link)`} onClick={(e) => e.preventDefault()}>
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                  <path d={path} fill="currentColor" fillRule="evenodd" />
                </svg>
              </a>
            ))}
          </div>
        </div>
      </div>

      <div className="footer-main">
        <nav className="footer-links" aria-label="Footer">
          {COLUMNS.map((column, i) => (
            <div key={i} className="footer-col">
              {column.map((group) => (
                <FooterGroup key={group.title} group={group} />
              ))}
            </div>
          ))}
        </nav>
      </div>

      <div className="footer-bottom">
        <div className="footer-bottom-inner">
          <p>
            <strong>{t('Payments are simulated')}</strong> — {t('no money moves.')}
          </p>
          <div className="footer-bottom-right">
            <p>
              Copyright © {year} - IRCTC Clone. {t('All Rights Reserved.')}
            </p>
            <p>{t('Academic project built for learning purposes. Not affiliated with IRCTC or Indian Railways. Train data is sample data.')}</p>
          </div>
        </div>
      </div>
    </footer>
  );
}
