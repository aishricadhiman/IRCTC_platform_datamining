import { stations, stationByCode } from '../../backend/src/shared/data/stations.js';
import { curatedTrains } from '../../backend/src/shared/data/trains.js';
import { CLASS_ORDER, TRAIN_TYPES } from '../../backend/src/shared/data/meta.js';
import { db } from '../../06-er-diagram-and-database/src/db.js';
import { createRng, pick, randInt, shuffle } from '../../backend/src/shared/lib/random.js';
import { DAY_CODES, addDays, dayOfWeek, istToEpoch, minutesToTime, timeToMinutes } from '../../backend/src/shared/lib/dates.js';
import { badRequest, notFound } from '../../backend/src/shared/lib/errors.js';

// Straight-line distance times a detour factor approximates track distance.
const RAIL_DETOUR = 1.18;
const MIN_TRAINS_PER_ROUTE = 4;
const FLAGSHIP_TYPES = new Set(['RAJDHANI', 'SHATABDI', 'VANDE_BHARAT', 'DURONTO', 'TEJAS']);
const DAY_TRAIN_TYPES = new Set(['SHATABDI', 'VANDE_BHARAT', 'JAN_SHATABDI', 'TEJAS']);

export function haversineKm(a, b) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

const railKm = (a, b) => haversineKm(a, b) * RAIL_DETOUR;

export function getStation(code) {
  const station = stationByCode.get(String(code).toUpperCase());
  if (!station) throw notFound(`Station ${code} not found`);
  return station;
}

const stationRef = (code) => {
  const s = stationByCode.get(code);
  return { code: s.code, name: s.name, city: s.city };
};

const sortClasses = (classes) => [...classes].sort((a, b) => CLASS_ORDER.indexOf(a) - CLASS_ORDER.indexOf(b));

function runsOnFlags(runsOn) {
  if (runsOn === 'DAILY') return DAY_CODES.map(() => true);
  return DAY_CODES.map((day) => runsOn.includes(day));
}

// Turns [code, arrival, departure] tuples into stops with day offsets and distances.
function buildStops(tuples) {
  let day = 0;
  let lastMinutes = null;
  let distance = 0;
  let previous = null;
  return tuples.map(([code, arrival, departure], index) => {
    const station = stationByCode.get(code);
    if (!station) throw new Error(`Unknown station ${code} in timetable`);
    if (previous) distance += railKm(previous, station);
    previous = station;

    const stop = { seq: index + 1, code, arrival, departure, arrDay: null, depDay: null, distance: Math.round(distance) };
    for (const [field, dayField] of [['arrival', 'arrDay'], ['departure', 'depDay']]) {
      if (!stop[field]) continue;
      const minutes = timeToMinutes(stop[field]);
      if (lastMinutes !== null && minutes < lastMinutes) day += 1;
      stop[dayField] = day;
      lastMinutes = minutes;
    }
    return stop;
  });
}

const registry = new Map();

for (const def of curatedTrains) {
  registry.set(def.number, {
    number: def.number,
    name: def.name,
    type: def.type,
    classes: sortClasses(def.classes ?? TRAIN_TYPES[def.type].classes),
    runsOn: runsOnFlags(def.runsOn),
    pantry: TRAIN_TYPES[def.type].catering || def.stops.length > 10,
    generated: false,
    stops: buildStops(def.stops),
  });
}
for (const train of db.data.generatedTrains) registry.set(train.number, train);

export const TRAIN_STATUSES = ['RUNNING', 'CANCELLED', 'DIVERTED'];

// Staff edits (name, type, status, remarks, ...) live in the data file and are
// replayed over the timetable on every start, so the registry stays the source of truth.
function applyOverrides() {
  for (const train of registry.values()) {
    train.status ??= 'RUNNING';
    train.remarks ??= null;
  }
  for (const [number, override] of Object.entries(db.data.trainOverrides)) {
    const train = registry.get(number);
    if (train) Object.assign(train, override);
  }
}
applyOverrides();

// In a service that only holds a copy of the train data (the console), the
// copy arrives after start-up; replication calls this to fold it in.
export function syncTrainRegistry() {
  for (const train of db.data.generatedTrains) registry.set(train.number, train);
  applyOverrides();
}

export function updateTrainDefinition(number, patch) {
  const train = getTrain(number);
  const before = {};
  for (const key of Object.keys(patch)) before[key] = train[key];
  Object.assign(train, patch);
  db.data.trainOverrides[train.number] = { ...(db.data.trainOverrides[train.number] ?? {}), ...patch };
  db.save();
  return { train, before };
}

export const allTrains = () => [...registry.values()];

export function getTrain(number) {
  const train = registry.get(String(number));
  if (!train) throw notFound(`Train ${number} not found`);
  return train;
}

function stopIndexes(train, from, to) {
  const fromIndex = train.stops.findIndex((s) => s.code === from);
  if (fromIndex < 0) return null;
  const toIndex = train.stops.findIndex((s, i) => i > fromIndex && s.code === to);
  return toIndex < 0 ? null : { fromIndex, toIndex };
}

// ---------------------------------------------------------------------------
// Generated trains: every searchable pair of stations gets a realistic set of
// services, created once and persisted so train numbers stay stable.
// ---------------------------------------------------------------------------

function typesForDistance(km) {
  if (km < 250) return ['JAN_SHATABDI', 'SUPERFAST', 'MAIL_EXPRESS', 'VANDE_BHARAT'];
  if (km < 700) return ['VANDE_BHARAT', 'SUPERFAST', 'MAIL_EXPRESS', 'SHATABDI', 'HUMSAFAR', 'JAN_SHATABDI'];
  if (km < 1300) return ['SUPERFAST', 'DURONTO', 'MAIL_EXPRESS', 'HUMSAFAR', 'GARIB_RATH'];
  return ['RAJDHANI', 'SUPERFAST', 'MAIL_EXPRESS', 'DURONTO', 'GARIB_RATH', 'HUMSAFAR'];
}

const NAME_SUFFIX = {
  RAJDHANI: 'RAJDHANI',
  SHATABDI: 'SHATABDI',
  VANDE_BHARAT: 'VANDE BHARAT',
  TEJAS: 'TEJAS EXP',
  DURONTO: 'DURONTO',
  HUMSAFAR: 'HUMSAFAR',
  GARIB_RATH: 'GARIB RATH',
  JAN_SHATABDI: 'JANSHATABDI',
  SUPERFAST: 'SF EXP',
  MAIL_EXPRESS: 'EXPRESS',
};

const NUMBER_PREFIXES = {
  RAJDHANI: ['12', '22'],
  SHATABDI: ['12'],
  VANDE_BHARAT: ['20', '22'],
  TEJAS: ['22'],
  DURONTO: ['12', '22'],
  HUMSAFAR: ['20', '22'],
  GARIB_RATH: ['12'],
  JAN_SHATABDI: ['12'],
  SUPERFAST: ['12', '20', '22'],
  MAIL_EXPRESS: ['11', '13', '16', '17', '18'],
};

function allocateNumberPair(rng, type) {
  for (let attempt = 0; attempt < 500; attempt += 1) {
    const prefix = pick(rng, NUMBER_PREFIXES[type]);
    const number = `${prefix}${randInt(rng, 10, 99)}${pick(rng, ['1', '3', '5', '7'])}`;
    const returnNumber = String(Number(number) + 1);
    if (!registry.has(number) && !registry.has(returnNumber)) return [number, returnNumber];
  }
  throw new Error('Could not allocate a train number');
}

// Walks from origin towards destination, each hop picking the station that adds
// the least detour close to the ideal hop length. Keeps routes nearly straight.
function pickIntermediateStations(origin, destination, type) {
  const direct = haversineKm(origin, destination);
  const flagship = FLAGSHIP_TYPES.has(type);
  const maxStops = flagship ? Math.min(6, Math.floor(direct / 220)) : Math.min(10, Math.floor(direct / 110));
  if (maxStops <= 0) return [];

  const hop = direct / (maxStops + 1);
  const chosen = [];
  let current = origin;
  while (chosen.length < maxStops) {
    const remaining = haversineKm(current, destination);
    if (remaining < hop * 1.4) break;
    let best = null;
    for (const s of stations) {
      if (s.code === origin.code || s.code === destination.code || chosen.includes(s)) continue;
      const toStation = haversineKm(current, s);
      const onward = haversineKm(s, destination);
      if (toStation < hop * 0.5 || toStation > hop * 1.6 || onward >= remaining) continue;
      const detour = toStation + onward - remaining;
      if (detour > remaining * 0.06) continue;
      const score = detour + Math.abs(toStation - hop) * 0.25;
      if (!best || score < best.score) best = { station: s, score };
    }
    if (!best) break;
    chosen.push(best.station);
    current = best.station;
  }
  return chosen;
}

function buildGeneratedTrain({ number, origin, destination, type, runsOn, rng, classes }) {
  const route = [origin, ...pickIntermediateStations(origin, destination, type), destination];
  const flagship = FLAGSHIP_TYPES.has(type);
  const speed = TRAIN_TYPES[type].speed * (0.92 + rng() * 0.16);
  const totalKm = route.slice(1).reduce((sum, s, i) => sum + railKm(route[i], s), 0);
  const runMinutes = (totalKm / speed) * 60;

  let departure;
  if (DAY_TRAIN_TYPES.has(type)) departure = runMinutes > 600 ? randInt(rng, 66, 96) * 5 : randInt(rng, 66, 186) * 5;
  else if (runMinutes < 540) departure = rng() < 0.6 ? randInt(rng, 252, 287) * 5 : randInt(rng, 72, 192) * 5;
  else departure = randInt(rng, 168, 282) * 5;

  let clock = departure;
  let distance = 0;
  const stops = route.map((station, index) => {
    if (index > 0) {
      const segment = railKm(route[index - 1], station);
      distance += segment;
      clock += Math.round((segment / speed) * 60);
    }
    const isFirst = index === 0;
    const isLast = index === route.length - 1;
    const arrivalAbs = isFirst ? null : clock;
    if (!isFirst && !isLast) clock += flagship ? 5 : pick(rng, [2, 2, 5, 5, 10]);
    const departureAbs = isLast ? null : clock;
    return {
      seq: index + 1,
      code: station.code,
      arrival: arrivalAbs === null ? null : minutesToTime(arrivalAbs),
      departure: departureAbs === null ? null : minutesToTime(departureAbs),
      arrDay: arrivalAbs === null ? null : Math.floor(arrivalAbs / 1440),
      depDay: departureAbs === null ? null : Math.floor(departureAbs / 1440),
      distance: Math.round(distance),
    };
  });

  return {
    number,
    name: `${origin.code} ${destination.code} ${NAME_SUFFIX[type]}`,
    type,
    classes,
    runsOn,
    pantry: TRAIN_TYPES[type].catering || totalKm > 800,
    generated: true,
    stops,
  };
}

function countDirectTrains(from, to) {
  return allTrains().filter((t) => stopIndexes(t, from, to)).length;
}

export function ensureTrainsForRoute(from, to) {
  const key = [from, to].sort().join('-');
  if (db.data.generatedPairs.includes(key)) return;

  const origin = getStation(from);
  const destination = getStation(to);
  const direct = haversineKm(origin, destination);
  const existing = Math.max(countDirectTrains(from, to), countDirectTrains(to, from));
  const needed = direct < 20 ? 0 : Math.max(0, MIN_TRAINS_PER_ROUTE - existing);

  const rng = createRng(`route:${key}`);
  const types = shuffle(rng, typesForDistance(direct * RAIL_DETOUR));
  const [a, b] = [origin, destination].sort((x, y) => x.code.localeCompare(y.code));

  for (let i = 0; i < needed; i += 1) {
    const type = types[i % types.length];
    let classes = TRAIN_TYPES[type].classes;
    if ((type === 'SUPERFAST' || type === 'MAIL_EXPRESS') && direct * RAIL_DETOUR < 250) classes = ['CC', '2S'];
    else if (type === 'SUPERFAST' && rng() < 0.5) classes = classes.filter((c) => c !== '1A');
    classes = sortClasses(classes);

    // The first two services on every route run daily so any date has trains.
    const runsOn = i < 2 ? DAY_CODES.map(() => true) : DAY_CODES.map(() => rng() < 0.55);
    if (!runsOn.some(Boolean)) runsOn[randInt(rng, 0, 6)] = true;

    const [outNumber, returnNumber] = allocateNumberPair(rng, type);
    for (const train of [
      buildGeneratedTrain({ number: outNumber, origin: a, destination: b, type, runsOn, rng, classes }),
      buildGeneratedTrain({ number: returnNumber, origin: b, destination: a, type, runsOn, rng, classes }),
    ]) {
      registry.set(train.number, train);
      db.data.generatedTrains.push(train);
    }
  }

  db.data.generatedPairs.push(key);
  db.save();
}

// ---------------------------------------------------------------------------
// Journeys and search
// ---------------------------------------------------------------------------

// Describes travelling on `train` from `from` to `to`, boarding on `date`.
export function buildJourney(train, from, to, date) {
  const indexes = stopIndexes(train, from, to);
  if (!indexes) return null;
  const fromStop = train.stops[indexes.fromIndex];
  const toStop = train.stops[indexes.toIndex];

  const runDate = addDays(date, -fromStop.depDay);
  const arrivalDate = addDays(runDate, toStop.arrDay);
  const departureEpoch = istToEpoch(date, fromStop.departure);
  const arrivalEpoch = istToEpoch(arrivalDate, toStop.arrival);

  // Days the train leaves the boarding station (can differ from the origin's days).
  const boardingRunsOn = DAY_CODES.map((_, day) => train.runsOn[(day - (fromStop.depDay % 7) + 7) % 7]);

  return {
    trainNumber: train.number,
    trainName: train.name,
    trainType: train.type,
    trainTypeLabel: TRAIN_TYPES[train.type].label,
    trainStatus: train.status,
    trainRemarks: train.remarks,
    classes: train.classes,
    pantry: train.pantry,
    from: stationRef(from),
    to: stationRef(to),
    source: stationRef(train.stops[0].code),
    destination: stationRef(train.stops[train.stops.length - 1].code),
    departureDate: date,
    departureTime: fromStop.departure,
    arrivalDate,
    arrivalTime: toStop.arrival,
    duration: Math.round((arrivalEpoch - departureEpoch) / 60000),
    distance: toStop.distance - fromStop.distance,
    halts: indexes.toIndex - indexes.fromIndex - 1,
    runDate,
    runsOn: boardingRunsOn,
    runsOnDate: train.runsOn[dayOfWeek(runDate)],
    departureEpoch,
    arrivalEpoch,
    fromIndex: indexes.fromIndex,
    toIndex: indexes.toIndex,
  };
}

// With `flexible`, trains not running on `date` are shown on their nearest
// running date within three days (never outside minDate..maxDate).
export function searchTrains({ from, to, date, flexible = false, minDate, maxDate }) {
  if (from === to) throw badRequest('Source and destination stations cannot be the same');
  getStation(from);
  getStation(to);
  ensureTrainsForRoute(from, to);

  const inWindow = (d) => (!minDate || d >= minDate) && (!maxDate || d <= maxDate);
  const results = [];
  for (const train of allTrains()) {
    let journey = buildJourney(train, from, to, date);
    if (!journey) continue;
    if (!journey.runsOnDate) {
      if (!flexible) continue;
      const alternative = [1, -1, 2, -2, 3, -3]
        .map((offset) => addDays(date, offset))
        .filter(inWindow)
        .map((d) => buildJourney(train, from, to, d))
        .find((j) => j.runsOnDate);
      if (!alternative) continue;
      journey = { ...alternative, alternateDate: true };
    }
    results.push(journey);
  }
  return results.sort((a, b) => a.departureEpoch - b.departureEpoch);
}

export function nextRunDates(train, from, to, startDate, count, lastDate) {
  const dates = [];
  for (let offset = 0; dates.length < count && offset < 21; offset += 1) {
    const date = addDays(startDate, offset);
    if (lastDate && date > lastDate) break;
    const journey = buildJourney(train, from, to, date);
    if (journey?.runsOnDate) dates.push(journey);
  }
  return dates;
}

export function getSchedule(number) {
  const train = getTrain(number);
  return {
    trainNumber: train.number,
    trainName: train.name,
    trainType: train.type,
    trainTypeLabel: TRAIN_TYPES[train.type].label,
    classes: train.classes,
    pantry: train.pantry,
    runsOn: train.runsOn,
    status: train.status,
    remarks: train.remarks,
    source: stationRef(train.stops[0].code),
    destination: stationRef(train.stops[train.stops.length - 1].code),
    stops: train.stops.map((stop) => {
      const station = stationByCode.get(stop.code);
      const halt = stop.arrival && stop.departure ? (timeToMinutes(stop.departure) - timeToMinutes(stop.arrival) + 1440) % 1440 : null;
      return {
        seq: stop.seq,
        code: stop.code,
        name: station.name,
        city: station.city,
        arrival: stop.arrival,
        departure: stop.departure,
        haltMinutes: halt,
        day: (stop.arrDay ?? stop.depDay) + 1,
        distance: stop.distance,
      };
    }),
  };
}

export function findTrains(query, limit = 10) {
  const q = String(query ?? '').trim().toUpperCase();
  if (!q) return [];
  return allTrains()
    .filter((t) => t.number.startsWith(q) || t.name.includes(q))
    .sort((a, b) => Number(!a.number.startsWith(q)) - Number(!b.number.startsWith(q)) || Number(a.generated) - Number(b.generated) || a.number.localeCompare(b.number))
    .slice(0, limit)
    .map((t) => ({
      trainNumber: t.number,
      trainName: t.name,
      trainTypeLabel: TRAIN_TYPES[t.type].label,
      source: stationRef(t.stops[0].code),
      destination: stationRef(t.stops[t.stops.length - 1].code),
    }));
}

// Shown when the station box is focused before anything is typed.
const POPULAR_STATIONS = ['NDLS', 'MMCT', 'CSMT', 'HWH', 'MAS', 'SBC', 'SC', 'BZA', 'PUNE', 'ADI', 'JP', 'LKO', 'PNBE', 'BSB', 'VSKP', 'GHY'];

export function searchStations(query, limit = 12) {
  const q = String(query ?? '').trim().toUpperCase();
  if (!q) {
    return POPULAR_STATIONS.slice(0, limit).map((code) => ({ ...stationRef(code), state: stationByCode.get(code).state }));
  }
  const score = (s) => {
    if (s.code === q) return 0;
    if (s.code.startsWith(q)) return 1;
    if (s.name.startsWith(q)) return 2;
    if (s.city.toUpperCase().startsWith(q)) return 3;
    if (s.name.includes(q) || s.city.toUpperCase().includes(q)) return 4;
    return 99;
  };
  return stations
    .map((s) => ({ s, rank: score(s) }))
    .filter((x) => x.rank < 99)
    .sort((a, b) => a.rank - b.rank || a.s.name.localeCompare(b.s.name))
    .slice(0, limit)
    .map((x) => ({ ...stationRef(x.s.code), state: x.s.state }));
}
