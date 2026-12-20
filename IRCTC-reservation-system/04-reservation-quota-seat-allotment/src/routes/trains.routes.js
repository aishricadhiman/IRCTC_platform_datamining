import { Router } from 'express';
import { z } from 'zod';
import { ADVANCE_RESERVATION_DAYS, CLASSES, CLASS_ORDER, QUOTAS } from '../../../backend/src/shared/data/meta.js';
import { addDays, isValidDateString, todayIst } from '../../../backend/src/shared/lib/dates.js';
import { unprocessable } from '../../../backend/src/shared/lib/errors.js';
import { parse } from '../../../backend/src/shared/lib/validate.js';
import { bookingWindow } from '../bookingService.js';
import { passengerFare } from '../fareService.js';
import { getAvailability, poolForJourney } from '../inventoryService.js';
import { runningStatus, trainsRunningNow } from '../runningStatusService.js';
import { buildJourney, findTrains, getSchedule, getTrain, nextRunDates, searchTrains } from '../trainService.js';

const router = Router();

const stationCode = z.string().trim().toUpperCase().regex(/^[A-Z]{1,5}$/, 'Select a valid station');
const dateString = z.string().refine(isValidDateString, 'Select a valid journey date');
const quota = z.enum(Object.keys(QUOTAS), 'Invalid quota').default('GN');

const searchSchema = z.object({
  from: stationCode,
  to: stationCode,
  date: dateString,
  classCode: z.enum(['ALL', ...CLASS_ORDER], 'Invalid class').default('ALL'),
  quota,
  flexible: z.string().optional().transform((v) => v === 'true'),
});

const availabilitySchema = z.object({
  from: stationCode,
  to: stationCode,
  date: dateString,
  classCode: z.enum(CLASS_ORDER, 'Invalid class'),
  quota,
  days: z.coerce.number().int().min(1).max(10).default(6),
});

const publicJourney = ({ fromIndex, toIndex, departureEpoch, arrivalEpoch, ...journey }) => journey;

function classStatus(journey, classCode, quotaCode) {
  const window = bookingWindow(journey, quotaCode, classCode);
  if (!window.open) return { type: window.code, label: window.message.toUpperCase(), bookable: false };
  return getAvailability(poolForJourney(journey, classCode, quotaCode));
}

function assertDateInWindow(date) {
  const today = todayIst();
  if (date < today) throw unprocessable('PAST_DATE', 'Journey date cannot be in the past.');
  const last = addDays(today, ADVANCE_RESERVATION_DAYS);
  if (date > last) throw unprocessable('ARP_EXCEEDED', `Reservations are open only up to ${ADVANCE_RESERVATION_DAYS} days in advance.`);
  return { today, last };
}

router.get('/search', (req, res) => {
  const q = parse(searchSchema, req.query);
  const { today, last } = assertDateInWindow(q.date);

  const trains = searchTrains({ from: q.from, to: q.to, date: q.date, flexible: q.flexible, minDate: today, maxDate: last })
    .filter((j) => q.classCode === 'ALL' || j.classes.includes(q.classCode))
    .map((journey) => ({
      ...publicJourney(journey),
      classAvailability: journey.classes.map((classCode) => ({
        classCode,
        classLabel: CLASSES[classCode].label,
        availability: classStatus(journey, classCode, q.quota),
        fare: passengerFare({ trainType: journey.trainType, classCode, quota: q.quota, distance: journey.distance, duration: journey.duration }).total,
      })),
    }));

  res.json({ from: q.from, to: q.to, date: q.date, classCode: q.classCode, quota: q.quota, count: trains.length, trains });
});

router.get('/', (req, res) => {
  res.json({ trains: findTrains(req.query.q, Math.min(Number(req.query.limit) || 10, 30)) });
});

router.get('/running-now', (req, res) => {
  res.set('Cache-Control', 'no-store').json({ serverTime: Date.now(), trains: trainsRunningNow(Math.min(Number(req.query.limit) || 8, 20)) });
});

router.get('/:number/schedule', (req, res) => {
  res.json(getSchedule(req.params.number));
});

// Simulated position of a run (see runningStatusService.js). `date` is the day the
// train leaves its origin; without it the run on the move (or the next one) is used.
router.get('/:number/running-status', (req, res) => {
  const { date } = req.query;
  if (date !== undefined && !isValidDateString(date)) throw unprocessable('INVALID_DATE', 'Use a YYYY-MM-DD date.');
  res.set('Cache-Control', 'no-store').json(runningStatus(req.params.number, date));
});

router.get('/:number/availability', (req, res) => {
  const train = getTrain(req.params.number);
  const q = parse(availabilitySchema, req.query);
  const { last } = assertDateInWindow(q.date);

  const journey = buildJourney(train, q.from, q.to, q.date);
  if (!journey) throw unprocessable('INVALID_ROUTE', `Train ${train.number} does not run from ${q.from} to ${q.to}.`);
  if (!train.classes.includes(q.classCode)) {
    throw unprocessable('CLASS_NOT_AVAILABLE', `${CLASSES[q.classCode].label} is not available in train ${train.number}.`);
  }

  const runs = nextRunDates(train, q.from, q.to, q.date, q.days, last);
  const fare = passengerFare({ trainType: train.type, classCode: q.classCode, quota: q.quota, distance: journey.distance, duration: journey.duration });

  res.json({
    trainNumber: train.number,
    trainName: train.name,
    classCode: q.classCode,
    classLabel: CLASSES[q.classCode].label,
    quota: q.quota,
    quotaLabel: QUOTAS[q.quota].label,
    from: journey.from,
    to: journey.to,
    distance: journey.distance,
    duration: journey.duration,
    fare,
    days: runs.map((run) => ({
      date: run.departureDate,
      departureTime: run.departureTime,
      arrivalDate: run.arrivalDate,
      availability: classStatus(run, q.classCode, q.quota),
    })),
  });
});

export default router;
