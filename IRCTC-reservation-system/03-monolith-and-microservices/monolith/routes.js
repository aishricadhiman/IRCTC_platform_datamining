import authRouter from '../../backend/src/account/auth.routes.js';
import adminUsersRouter from '../../backend/src/account/adminUsers.routes.js';
import { usersRouter } from '../../backend/src/account/users.routes.js';
import consoleAdminRouter from '../../backend/src/staff-console/admin.routes.js';
import announcementsRouter from '../../backend/src/staff-console/announcements.routes.js';
import { registerAuditSubscriptions } from '../../backend/src/staff-console/auditService.js';
import reservationAdminRouter from '../../04-reservation-quota-seat-allotment/src/admin/admin.routes.js';
import bookingsRouter from '../../04-reservation-quota-seat-allotment/src/routes/bookings.routes.js';
import metaRouter from '../../04-reservation-quota-seat-allotment/src/routes/meta.routes.js';
import pnrRouter from '../../04-reservation-quota-seat-allotment/src/routes/pnr.routes.js';
import stationsRouter from '../../04-reservation-quota-seat-allotment/src/routes/stations.routes.js';
import trainsRouter from '../../04-reservation-quota-seat-allotment/src/routes/trains.routes.js';
import adminPaymentsRouter from '../../07-payment-gateway/src/adminPayments.routes.js';
import paymentsRouter from '../../07-payment-gateway/src/payments.routes.js';
import { registerPaymentSubscriptions } from '../../07-payment-gateway/src/paymentService.js';
import forecastRouter from '../../02-forecasting-model/src/forecast.routes.js';
import { registerObservationSubscriptions } from '../../02-forecasting-model/src/observations.js';
import { registerPredictorSubscriptions } from '../../02-forecasting-model/src/predictor.js';
import { adminLiveRouter, liveRouter } from '../../05-redis-and-service-sync/src/live.js';

// Every public route of the system and the module that serves it. The
// microservices split exactly this table between services
// (../microservices/services.js); the monolith mounts all of it in one app.

export const ROUTES = [
  ['/api/auth', authRouter],
  ['/api/users', usersRouter],
  ['/api/meta', metaRouter],
  ['/api/stations', stationsRouter],
  ['/api/trains', trainsRouter],
  ['/api/bookings', bookingsRouter],
  ['/api/pnr', pnrRouter],
  ['/api/payments', paymentsRouter],
  ['/api/announcements', announcementsRouter],
  ['/api/forecast', forecastRouter],
  ['/api/live', liveRouter],
  ['/api/admin/live', adminLiveRouter],
  ['/api/admin', reservationAdminRouter],
  ['/api/admin', adminUsersRouter],
  ['/api/admin', adminPaymentsRouter],
  ['/api/admin', consoleAdminRouter],
];

// Event handlers: in the monolith they all live in this one process.
export function registerAllSubscriptions() {
  registerPaymentSubscriptions();
  registerAuditSubscriptions();
  registerObservationSubscriptions();
  registerPredictorSubscriptions();
}
