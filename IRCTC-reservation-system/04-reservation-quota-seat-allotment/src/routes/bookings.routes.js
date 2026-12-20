import { Router } from 'express';
import { requireAuth } from '../../../backend/src/shared/middleware/auth.js';
import {
  cancelBooking,
  cancellationQuote,
  createBooking,
  findOwnedBooking,
  formatBooking,
  listBookings,
  quoteBooking,
} from '../bookingService.js';

const router = Router();
router.use(requireAuth);

router.post('/quote', (req, res) => {
  res.json(quoteBooking(req.body ?? {}));
});

router.post('/', async (req, res) => {
  const booking = await createBooking(req.user, req.body ?? {});
  res.status(201).json({ booking: formatBooking(booking) });
});

router.get('/', (req, res) => {
  res.json({ bookings: listBookings(req.user) });
});

router.get('/:id', (req, res) => {
  res.json({ booking: formatBooking(findOwnedBooking(req.user, req.params.id)) });
});

router.post('/:id/cancel/quote', (req, res) => {
  res.json(cancellationQuote(req.user, req.params.id, req.body ?? {}));
});

router.post('/:id/cancel', (req, res) => {
  res.json(cancelBooking(req.user, req.params.id, req.body ?? {}));
});

export default router;
