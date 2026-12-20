import { Router } from 'express';
import { getPnrStatus } from '../bookingService.js';

// Public PNR enquiry: no login, and no passenger names in the answer.
const router = Router();

router.get('/:pnr', (req, res) => {
  res.json(getPnrStatus(req.params.pnr));
});

export default router;
