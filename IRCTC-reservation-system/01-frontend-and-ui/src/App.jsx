import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import RequireAuth from './passenger/03-sign-in/RequireAuth';
import Layout from './shared/layout/Layout';
import AccountLayout from './passenger/07-manage-trips/AccountLayout';
import BookingHistoryPage from './passenger/07-manage-trips/BookingHistoryPage';
import ChangePasswordPage from './passenger/07-manage-trips/ChangePasswordPage';
import MasterListPage from './passenger/07-manage-trips/MasterListPage';
import ProfilePage from './passenger/07-manage-trips/ProfilePage';
import TicketPage from './passenger/07-manage-trips/TicketPage';
import ConfirmationPage from './passenger/06-ticket/ConfirmationPage';
import PassengerDetailsPage from './passenger/04-booking/PassengerDetailsPage';
import PaymentPage from './passenger/05-payment/PaymentPage';
import ReviewJourneyPage from './passenger/04-booking/ReviewJourneyPage';
import HomePage from './passenger/01-search/HomePage';
import NotFoundPage from './shared/pages/NotFoundPage';
import PnrStatusPage from './passenger/07-manage-trips/PnrStatusPage';
import RegisterPage from './passenger/03-sign-in/RegisterPage';
import ServicePage from './shared/pages/ServicePage';
import TrainListPage from './passenger/02-train-results/TrainListPage';
import TrainSchedulePage from './passenger/02-train-results/TrainSchedulePage';
import RunningStatusPage from './passenger/08-running-status/RunningStatusPage';

const ConsoleApp = lazy(() => import('./staff-console/ConsoleApp'));

export default function App() {
  return (
    <Routes>
      {/* Staff console: its own shell and routes, same origin and session. Loaded
          on demand so passengers never download the operations bundle. */}
      <Route
        path="console/*"
        element={
          <Suspense fallback={<div className="console-boot">Loading console…</div>}>
            <ConsoleApp />
          </Suspense>
        }
      />

      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="train-list" element={<TrainListPage />} />
        <Route path="pnr-status" element={<PnrStatusPage />} />
        <Route path="train-schedule" element={<TrainSchedulePage />} />
        <Route path="train-running-status" element={<RunningStatusPage />} />
        <Route path="register" element={<RegisterPage />} />
        <Route path="services/:slug" element={<ServicePage />} />

        <Route element={<RequireAuth />}>
          <Route path="booking/passengers" element={<PassengerDetailsPage />} />
          <Route path="booking/review" element={<ReviewJourneyPage />} />
          <Route path="booking/payment/:bookingId" element={<PaymentPage />} />
          <Route path="booking/confirmation/:bookingId" element={<ConfirmationPage />} />
          <Route path="my-account" element={<AccountLayout />}>
            <Route index element={<Navigate to="bookings" replace />} />
            <Route path="bookings" element={<BookingHistoryPage />} />
            <Route path="bookings/:id" element={<TicketPage />} />
            <Route path="master-list" element={<MasterListPage />} />
            <Route path="profile" element={<ProfilePage />} />
            <Route path="change-password" element={<ChangePasswordPage />} />
          </Route>
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
