// Client side of "Track your train". The API sends the stops with expected times
// (04-reservation-quota-seat-allotment/src/runningStatusService.js); these are the
// same steps it uses, run here every second so the train moves between refreshes.

const IST_OFFSET_MS = 330 * 60_000;
const HOUR_MS = 3_600_000;

export const istClock = (ms) => (ms == null ? '--:--' : new Date(ms + IST_OFFSET_MS).toISOString().slice(11, 16));
export const istDate = (ms) => new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 10);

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
      const hours = (next.expectedArrival - stop.expectedDeparture) / HOUR_MS;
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

// 3 h 05 m 12 s, 12 min 30 s, 45 s: always to the second, so it visibly ticks.
export function countdown(ms) {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  if (h) return `${h} h ${String(m).padStart(2, '0')} m ${s} s`;
  if (m) return `${m} min ${s} s`;
  return `${Number(s)} s`;
}

export const delayText = (minutes) => (minutes == null ? '' : minutes <= 0 ? 'On time' : `${minutes} min late`);
export const delayTone = (minutes) => (minutes == null ? 'none' : minutes <= 0 ? 'ok' : minutes <= 15 ? 'warn' : 'bad');
