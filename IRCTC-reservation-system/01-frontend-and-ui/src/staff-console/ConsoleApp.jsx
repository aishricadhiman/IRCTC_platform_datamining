import { Navigate, Route, Routes } from 'react-router-dom';
import './console.css';
import ConsoleShell from './ConsoleShell';
import { ConsoleProvider, useConsole } from './ConsoleContext';
import AnnouncementsPage from './pages/AnnouncementsPage';
import AuditPage from './pages/AuditPage';
import BookingsPage from './pages/BookingsPage';
import OverviewPage from './pages/OverviewPage';
import PaymentsPage from './pages/PaymentsPage';
import ReportsPage from './pages/ReportsPage';
import TrainDetailPage from './pages/TrainDetailPage';
import TrainsPage from './pages/TrainsPage';
import UsersPage from './pages/UsersPage';

// Unknown console URLs land on the overview, wherever the console is mounted.
function RedirectToOverview() {
  const { basePath } = useConsole();
  return <Navigate to={basePath} replace />;
}

// Mounted by the app router at /console/*; every route below is relative to it.
export default function ConsoleApp() {
  return (
    <ConsoleProvider>
      <Routes>
        <Route element={<ConsoleShell />}>
          <Route index element={<OverviewPage />} />
          <Route path="bookings" element={<BookingsPage />} />
          <Route path="trains" element={<TrainsPage />} />
          <Route path="trains/:number" element={<TrainDetailPage />} />
          <Route path="users" element={<UsersPage />} />
          <Route path="payments" element={<PaymentsPage />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="announcements" element={<AnnouncementsPage />} />
          <Route path="audit" element={<AuditPage />} />
          <Route path="*" element={<RedirectToOverview />} />
        </Route>
      </Routes>
    </ConsoleProvider>
  );
}
