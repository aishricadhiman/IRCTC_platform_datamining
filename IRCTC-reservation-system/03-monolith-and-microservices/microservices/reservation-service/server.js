import './env.js';
import reservationAdminRouter from '../../../04-reservation-quota-seat-allotment/src/admin/admin.routes.js';
import { expireStaleBookings } from '../../../04-reservation-quota-seat-allotment/src/bookingService.js';
import bookingsRouter from '../../../04-reservation-quota-seat-allotment/src/routes/bookings.routes.js';
import internalRouter from '../../../04-reservation-quota-seat-allotment/src/routes/internal.routes.js';
import metaRouter from '../../../04-reservation-quota-seat-allotment/src/routes/meta.routes.js';
import pnrRouter from '../../../04-reservation-quota-seat-allotment/src/routes/pnr.routes.js';
import stationsRouter from '../../../04-reservation-quota-seat-allotment/src/routes/stations.routes.js';
import trainsRouter from '../../../04-reservation-quota-seat-allotment/src/routes/trains.routes.js';
import { loadLatestModel, registerPredictorSubscriptions } from '../../../02-forecasting-model/src/predictor.js';
import { startService } from '../createService.js';

// Reservation service: search, availability, quotas, seat allotment, bookings, charts.
// It serves predictions inline (the model is loaded in-process and hot-reloaded
// when the forecast service publishes a new one).
await startService('reservation-service', {
  routes: [
    ['/api/meta', metaRouter],
    ['/api/stations', stationsRouter],
    ['/api/trains', trainsRouter],
    ['/api/bookings', bookingsRouter],
    ['/api/pnr', pnrRouter],
    ['/api/admin', reservationAdminRouter],
  ],
  internalRoutes: [['/internal', internalRouter]],
  subscriptions: [registerPredictorSubscriptions],
  onStart: async () => {
    await loadLatestModel();
    expireStaleBookings();
    setInterval(expireStaleBookings, 60_000).unref();
  },
});
