import { Router } from 'express';
import { getStation, searchStations } from '../trainService.js';

const router = Router();

router.get('/', (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 12, 50);
  res.json({ stations: searchStations(req.query.q, limit) });
});

router.get('/:code', (req, res) => {
  const { code, name, city, state } = getStation(req.params.code);
  res.json({ station: { code, name, city, state } });
});

export default router;
