import { Link, useParams } from 'react-router-dom';
import { Construction, TrainFront } from 'lucide-react';
import { useDocumentTitle } from '../hooks/common';

const TITLES = {
  'charts-vacancy': 'Charts / Vacancy',
  'e-catering': 'E-Catering',
  'irctc-exchange': 'IRCTC Exchange',
  'rail-drishti': 'Rail Drishti',
  'help-support': 'Help & Support',
  'contact-us': 'Contact Us',
  'about-us': 'About Us',
  'agent-login': 'Agent Login',
  'refund-rules': 'Refund Rules',
  'ask-disha': 'Ask Disha ChatBot',
  'e-wallet': 'IRCTC eWallet',
  ipay: 'IRCTC-iPAY Payment Gateway',
  'mobile-app': 'IRCTC Official App',
  'divyangjan-facilities': 'Person With Disability Facilities',
  'maharajas-express': "Maharajas' Express",
  'bharat-gaurav': 'Bharat Gaurav Tourist Train',
  ntes: 'NTES - National Train Enquiry System',
  loyalty: 'Loyalty Program',
  'co-branded-card': 'IRCTC Co-branded Card Benefits',
  dmrc: 'DMRC Ticket Booking at IRCTC',
  'e-pantry': 'E-Pantry',
  tatkal: 'Tatkal Booking Timings',
  'irctc-zone': 'IRCTC Zone',
};

const titleFor = (slug) => TITLES[slug] ?? slug.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');

// Sections outside the train booking module (other teams' parts of the site) land here.
export default function ServicePage() {
  const { slug } = useParams();
  const title = titleFor(slug);
  useDocumentTitle(title);

  return (
    <div className="container page narrow-page">
      <div className="card service-placeholder">
        <span className="service-placeholder-icon">
          <Construction size={40} aria-hidden="true" />
        </span>
        <h1>{title}</h1>
        <p>
          This section is part of the wider IRCTC portal and is not included in the train booking module yet. It will be connected here once
          its service is available.
        </p>
        {slug === 'refund-rules' && (
          <div className="refund-rules">
            <h2>Cancellation charges on e-tickets (summary)</h2>
            <ul>
              <li>Confirmed ticket, more than 48 hours before departure: flat charge — AC First/Exec. Chair ₹240, AC 2 Tier ₹200, AC 3 Tier/Chair Car/3 Economy ₹180, Sleeper ₹120, Second Sitting ₹60 (plus GST on AC classes).</li>
              <li>Between 48 and 12 hours before departure: 25% of the fare (minimum the flat charge).</li>
              <li>Between 12 and 4 hours before departure: 50% of the fare (minimum the flat charge).</li>
              <li>RAC / Waitlisted tickets: clerkage of ₹60 (plus GST on AC classes) up to 30 minutes before departure.</li>
              <li>Confirmed Tatkal tickets are not refunded on cancellation.</li>
            </ul>
          </div>
        )}
        <div className="row service-placeholder-actions">
          <Link to="/" className="btn btn-primary">
            <TrainFront size={18} /> Book Train Tickets
          </Link>
          <Link to="/pnr-status" className="btn btn-outline">
            PNR Enquiry
          </Link>
        </div>
      </div>
    </div>
  );
}
