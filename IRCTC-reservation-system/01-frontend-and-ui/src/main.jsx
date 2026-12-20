import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './passenger/03-sign-in/AuthContext';
import { BookingProvider } from './passenger/04-booking/BookingContext';
import { LanguageProvider } from './shared/context/LanguageContext';
import { MetaProvider } from './shared/context/MetaContext';
import { ToastProvider } from './shared/context/ToastContext';
import './shared/styles/base.css';
import './shared/ui/components.css';
import './shared/live/live.css';
import './shared/layout/layout.css';
import './passenger/01-search/home.css';
import './passenger/02-train-results/trains.css';
import './passenger/04-booking/booking.css';
import './passenger/07-manage-trips/account.css';
import './passenger/06-ticket/ticket.css';
import './passenger/08-running-status/running-status.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <LanguageProvider>
        <ToastProvider>
          <AuthProvider>
            <MetaProvider>
              <BookingProvider>
                <App />
              </BookingProvider>
            </MetaProvider>
          </AuthProvider>
        </ToastProvider>
      </LanguageProvider>
    </BrowserRouter>
  </StrictMode>,
);
