import { Router } from 'express';
import { requireInternal } from '../../../backend/src/shared/middleware/auth.js';
import { recordPaymentResult, startBookingPayment } from '../paymentHooks.js';

// Service-to-service API of the reservation service. Only other services call it
// (with the shared X-Internal-Token); the gateway never routes /internal.

const router = Router();
router.use(requireInternal);

router.post('/bookings/:id/payment-start', (req, res) => {
  const { userId, method, paymentId } = req.body ?? {};
  res.json(startBookingPayment({ userId, bookingId: req.params.id, method, paymentId }));
});

router.post('/bookings/:id/payment-result', async (req, res) => {
  const { userId, outcome, message } = req.body ?? {};
  res.json(await recordPaymentResult({ userId, bookingId: req.params.id, outcome, message }));
});

export default router;
