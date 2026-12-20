import { TRAIN_TYPES } from '../../backend/src/shared/data/meta.js';
import { stationByCode } from '../../backend/src/shared/data/stations.js';
import { addDays, dayOfWeek, istToEpoch, timeToMinutes, todayIst } from '../../backend/src/shared/lib/dates.js';
import { unprocessable } from '../../backend/src/shared/lib/errors.js';
import { createRng, hashString, randInt } from '../../backend/src/shared/lib/random.js';
import { allTrains, getTrain } from './trainService.js';

// "Where is my train": the position of a run, worked out from the timetable plus
// a delay. There is no GPS feed behind it. Delays come from a generator seeded by
// train and run date, so every visitor and every refresh sees the same run, and
// they drift from station to station the way real ones do.

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const PUNCTUAL_TYPES = new Set(['RAJDHANI', 'SHATABDI', 'VANDE_BHARAT', 'TEJAS', 'DURONTO']);

const haltOf = (stop) =>
  stop.arrival && stop.departure ? (timeToMinutes(stop.departure) - timeToMinutes(stop.arrival) + 1440) % 1440 : 0;

// Minutes late at each stop: [{ arrival, departure }]. A late train makes up a
// little time at long halts.
function delaysFor(train, runDate) {
  const rng = createRng(`running|${train.number}|${runDate}`);
  const punctual = PUNCTUAL_TYPES.has(train.type);
  const onTime = rng() < (punctual ? 0.45 : 0.25);
  let delay = onTime ? 0 : randInt(rng, 0, punctual ? 8 : 20);
  return train.stops.map((stop, index) => {
    if (index > 0) delay = Math.max(0, delay + (onTime ? randInt(rng, -1, 1) : randInt(rng, punctual ? -3 : -5, punctual ? 5 : 10)));
    const arrival = stop.arrival ? delay : null;
    if (stop.departure) delay = Math.max(0, delay - Math.max(0, Math.floor((haltOf(stop) - 2) / 2)));
    return { arrival, departure: stop.departure ? delay : null };
  });
}

function stopsFor(train, runDate) {
  const delays = delaysFor(train, runDate);
  const at = (day, hhmm) => istToEpoch(addDays(runDate, day), hhmm);
  return train.stops.map((stop, index) => {
    const station = stationByCode.get(stop.code);
    const scheduledArrival = stop.arrival ? at(stop.arrDay, stop.arrival) : null;
    const scheduledDeparture = stop.departure ? at(stop.depDay, stop.departure) : null;
    const { arrival, departure } = delays[index];
    return {
      seq: stop.seq,
      code: stop.code,
      name: station?.name ?? stop.code,
      city: station?.city ?? null,
      distance: stop.distance,
      day: (stop.arrDay ?? stop.depDay) + 1,
      haltMinutes: stop.arrival && stop.departure ? haltOf(stop) : null,
      platform: 1 + (hashString(`${train.number}|${stop.code}`) % 6),
      scheduledArrival,
      scheduledDeparture,
      expectedArrival: scheduledArrival === null ? null : scheduledArrival + arrival * MINUTE,
      expectedDeparture: scheduledDeparture === null ? null : scheduledDeparture + departure * MINUTE,
      arrivalDelay: arrival,
      departureDelay: departure,
    };
  });
}

// Where the run is at `now`. The website runs the same steps every second to move
// the train between refreshes (src/passenger/08-running-status/runningStatus.js).
export function positionAt(stops, now) {
  const last = stops.length - 1;
  if (now < stops[0].expectedDeparture) return { state: 'NOT_STARTED', index: 0, delay: stops[0].departureDelay };
  if (now >= stops[last].expectedArrival) return { state: 'ARRIVED', index: last, delay: stops[last].arrivalDelay };
  for (let i = 0; i < last; i += 1) {
    const stop = stops[i];
    const next = stops[i + 1];
    if (stop.expectedArrival !== null && now >= stop.expectedArrival && now < stop.expectedDeparture) {
      return { state: 'AT_STATION', index: i, delay: stop.departureDelay, distance: stop.distance };
    }
    if (now >= stop.expectedDeparture && now < next.expectedArrival) {
      const fraction = (now - stop.expectedDeparture) / (next.expectedArrival - stop.expectedDeparture);
      const hours = (next.expectedArrival - stop.expectedDeparture) / HOUR;
      return {
        state: 'RUNNING',
        index: i,
        fraction,
        delay: next.arrivalDelay,
        distance: Math.round(stop.distance + fraction * (next.distance - stop.distance)),
        speedKmph: hours > 0 ? Math.round((next.distance - stop.distance) / hours) : null,
      };
    }
  }
  return { state: 'ARRIVED', index: last, delay: stops[last].arrivalDelay };
}

function runWindow(train, runDate) {
  const first = train.stops[0];
  const last = train.stops[train.stops.length - 1];
  return {
    runDate,
    start: istToEpoch(addDays(runDate, first.depDay), first.departure),
    end: istToEpoch(addDays(runDate, last.arrDay), last.arrival),
  };
}

// Runs worth showing: any still on the move, the next one to leave and the last to arrive.
function runsAround(train, now) {
  const today = todayIst();
  // Two weeks around today, so a weekly train always has a last and a next run.
  const windows = Array.from({ length: 14 }, (_, i) => addDays(today, i - 7))
    .filter((date) => train.runsOn[dayOfWeek(date)])
    .map((date) => runWindow(train, date));
  const lateness = 3 * HOUR; // a run can still be on the move after its timetabled arrival
  const moving = windows.filter((w) => w.start <= now && now < w.end + lateness);
  const next = windows.find((w) => w.start > now);
  const finished = windows.filter((w) => w.end + lateness <= now).at(-1);
  const runs = [finished, ...moving, next].filter(Boolean);
  return [...new Map(runs.map((w) => [w.runDate, w])).values()].sort((a, b) => a.start - b.start);
}

function pickRun(train, runs, now) {
  return runs.find((w) => w.start <= now && now < w.end + 3 * HOUR) ?? runs.find((w) => w.start > now) ?? runs.at(-1);
}

export function runningStatus(number, date) {
  const train = getTrain(number);
  const now = Date.now();
  const runs = runsAround(train, now);
  let runDate = date;
  if (runDate) {
    if (!train.runsOn[dayOfWeek(runDate)]) {
      throw unprocessable('NOT_RUNNING', `Train ${train.number} does not leave ${train.stops[0].code} on ${runDate}.`);
    }
    if (!runs.some((w) => w.runDate === runDate)) runs.push(runWindow(train, runDate));
  } else {
    runDate = pickRun(train, runs, now)?.runDate ?? todayIst();
  }

  const stops = stopsFor(train, runDate);
  const cancelled = train.status === 'CANCELLED';
  const position = cancelled ? { state: 'CANCELLED', index: 0, delay: null } : positionAt(stops, now);
  const source = stops[0];
  const destination = stops[stops.length - 1];
  return {
    trainNumber: train.number,
    trainName: train.name,
    trainTypeLabel: TRAIN_TYPES[train.type].label,
    trainStatus: train.status,
    remarks: train.remarks,
    source: { code: source.code, name: source.name },
    destination: { code: destination.code, name: destination.name },
    totalDistance: destination.distance,
    runDate,
    runs: runs.sort((a, b) => a.start - b.start).map((w) => ({ runDate: w.runDate })),
    serverTime: now,
    simulated: true,
    position,
    stops,
  };
}

// Trains between their first departure and last arrival right now, for the
// "running now" picks on the live status page.
export function trainsRunningNow(limit = 8) {
  const now = Date.now();
  const running = [];
  for (const train of allTrains()) {
    if (train.status === 'CANCELLED') continue;
    const run = runsAround(train, now).find((w) => w.start <= now && now < w.end + 3 * HOUR);
    if (!run) continue;
    const stops = stopsFor(train, run.runDate);
    const position = positionAt(stops, now);
    if (!['RUNNING', 'AT_STATION'].includes(position.state)) continue;
    const here = stops[position.index];
    const next = position.state === 'RUNNING' ? stops[position.index + 1] : null;
    running.push({
      trainNumber: train.number,
      trainName: train.name,
      trainTypeLabel: TRAIN_TYPES[train.type].label,
      generated: train.generated,
      runDate: run.runDate,
      source: { code: stops[0].code, name: stops[0].name },
      destination: { code: stops.at(-1).code, name: stops.at(-1).name },
      state: position.state,
      delayMinutes: position.delay ?? 0,
      at: here.code,
      next: next?.code ?? null,
      progressPct: Math.round(((position.distance ?? here.distance) / (stops.at(-1).distance || 1)) * 100),
    });
  }
  return running
    .sort((a, b) => Number(a.generated) - Number(b.generated) || a.trainNumber.localeCompare(b.trainNumber))
    .slice(0, limit)
    .map(({ generated: _generated, ...train }) => train);
}
