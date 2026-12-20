import { Router } from 'express';
import { listPublicAnnouncements } from './announcementService.js';

const router = Router();

// Public: the alert strip on every passenger page reads this on load.
router.get('/', (_req, res) => {
  res.set('Cache-Control', 'no-store').json(listPublicAnnouncements());
});

export default router;
