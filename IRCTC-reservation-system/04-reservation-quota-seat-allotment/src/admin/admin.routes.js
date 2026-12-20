import { Router } from 'express';
import { requireAdmin, requireAuth, requireStaff } from '../../../backend/src/shared/middleware/auth.js';
import { recordAudit } from '../../../backend/src/staff-console/auditService.js';
import {
  cancelAdminBooking,
  getAdminBooking,
  listAdminBookings,
  quoteAdminCancellation,
  resendTicket,
} from './adminBookingService.js';
import { getAdminTrain, listAdminTrains, prepareChart, updateInventory, updateTrain } from './adminTrainService.js';

// Staff endpoints over reservation data: bookings, trains, inventory, charts.
// Mounted at /api/admin; in the microservices they run in the reservation service.

const router = Router();
router.use(['/bookings', '/trains'], requireAuth, requireStaff);

// --- Bookings ---------------------------------------------------------------

router.get('/bookings', (req, res) => {
  res.json(listAdminBookings(req.query));
});

router.get('/bookings/:idOrPnr', (req, res) => {
  res.json({ booking: getAdminBooking(req.params.idOrPnr) });
});

router.post('/bookings/:idOrPnr/cancel/quote', (req, res) => {
  res.json(quoteAdminCancellation(req.user, req.params.idOrPnr, req.body ?? {}));
});

router.post('/bookings/:idOrPnr/cancel', (req, res) => {
  const { cancellation, booking, reason } = cancelAdminBooking(req.user, req.params.idOrPnr, req.body ?? {});
  recordAudit(req.user, 'BOOKING_CANCELLED', `booking:${booking.id}`, `Cancelled passenger(s) ${cancellation.passengerNos.join(', ')} on PNR ${booking.pnr}`, {
    pnr: booking.pnr,
    reason,
    passengerNos: cancellation.passengerNos,
    refundAmount: cancellation.refundAmount,
    charges: cancellation.charges,
  });
  res.json({ cancellation, booking });
});

router.post('/bookings/:idOrPnr/resend', (req, res) => {
  const result = resendTicket(req.params.idOrPnr, req.body ?? {});
  recordAudit(req.user, 'TICKET_RESENT', `booking:${req.params.idOrPnr}`, `Resent e-ticket for PNR ${result.pnr} by ${result.channel}`, { to: result.to, channel: result.channel });
  res.json({ sent: result.sent, channel: result.channel, to: result.to });
});

// --- Trains, schedules, inventory -------------------------------------------

router.get('/trains', (req, res) => {
  res.json(listAdminTrains(req.query));
});

router.get('/trains/:number', (req, res) => {
  res.json(getAdminTrain(req.params.number));
});

router.patch('/trains/:number', requireAdmin, (req, res) => {
  const { train, diff } = updateTrain(req.params.number, req.body ?? {});
  recordAudit(req.user, 'TRAIN_UPDATED', `train:${train.number}`, `Updated ${Object.keys(diff).join(', ')} on ${train.number}`, diff);
  res.json({ train });
});

router.patch('/trains/:number/inventory', requireAdmin, (req, res) => {
  const result = updateInventory(req.params.number, req.body ?? {});
  recordAudit(
    req.user,
    'INVENTORY_UPDATED',
    `train:${req.params.number}`,
    `${result.classCode}/${result.quota} on ${result.date}: ${result.before.total} → ${result.after.total} seats`,
    result,
  );
  res.json(result);
});

router.post('/trains/:number/chart', (req, res) => {
  const result = prepareChart(req.user, req.params.number, req.body ?? {});
  recordAudit(
    req.user,
    'CHART_PREPARED',
    `train:${result.trainNumber}`,
    `Chart prepared for ${result.trainNumber} on ${result.date}`,
    result,
  );
  res.json(result);
});

export default router;
