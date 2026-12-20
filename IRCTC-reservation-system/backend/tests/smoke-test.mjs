// End-to-end API smoke test for the reference backend.
// Start the server with CAPTCHA_DEBUG=1 (so the test can read captcha answers), then:
//   API_URL=http://localhost:5050/api node scripts/smoke-test.mjs

const API = process.env.API_URL ?? 'http://localhost:5050/api';
let token = null;
let failures = 0;

async function call(method, path, body) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null };
}

function check(name, condition, extra) {
  if (condition) console.log(`  ✔ ${name}`);
  else {
    failures += 1;
    console.log(`  ✘ ${name}`, extra !== undefined ? JSON.stringify(extra).slice(0, 400) : '');
  }
}

const addDays = (days) => {
  const d = new Date(Date.now() + 5.5 * 3600e3);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

async function captcha() {
  const { data } = await call('GET', '/auth/captcha');
  if (!data.answer) throw new Error('Start the server with CAPTCHA_DEBUG=1 to run this test');
  return { captchaId: data.captchaId, captchaText: data.answer };
}

console.log('Search');
const routes = [['MMCT', 'NDLS'], ['GNT', 'VSKP'], ['SBC', 'HWH'], ['JP', 'ADI'], ['NDLS', 'HWH'], ['TVC', 'GHY'], ['PUNE', 'SC'], ['MAS', 'SBC'], ['CSMT', 'PUNE']];
const date = addDays(10);
for (const [from, to] of routes) {
  const { status, data } = await call('GET', `/trains/search?from=${from}&to=${to}&date=${date}`);
  check(`${from} → ${to}: ${data.count} trains`, status === 200 && data.count >= 2, data);
  for (const t of data.trains ?? []) {
    const hours = t.duration / 60;
    const speed = t.distance / hours;
    const summary = `${t.trainNumber} ${t.trainName.padEnd(26)} ${t.departureTime}→${t.arrivalTime} ${Math.floor(hours)}h ${t.distance}km ${Math.round(speed)}km/h ${t.classAvailability.map((c) => `${c.classCode}:${c.availability.label}:₹${c.fare}`).join(' ')}`;
    if (speed < 35 || speed > 110) check(`realistic speed for ${summary}`, false);
    else console.log(`      ${summary}`);
  }
}

const badDate = await call('GET', `/trains/search?from=MMCT&to=NDLS&date=${addDays(-1)}`);
check('past date is rejected', badDate.status === 422 && badDate.data.error.code === 'PAST_DATE', badDate.data);
const sameStation = await call('GET', `/trains/search?from=MMCT&to=MMCT&date=${date}`);
check('same source and destination rejected', sameStation.status === 400, sameStation.data);

console.log('Auth');
const wrongCaptcha = await call('POST', '/auth/login', { username: 'demo', password: 'Demo@1234', captchaId: (await captcha()).captchaId, captchaText: 'XXXXX' });
check('wrong captcha rejected', wrongCaptcha.status === 422 && wrongCaptcha.data.error.code === 'INVALID_CAPTCHA', wrongCaptcha.data);
const wrongPassword = await call('POST', '/auth/login', { username: 'demo', password: 'nope', ...(await captcha()) });
check('wrong password rejected', wrongPassword.status === 401, wrongPassword.data);
const login = await call('POST', '/auth/login', { username: 'demo', password: 'Demo@1234', ...(await captcha()) });
check('demo login works', login.status === 200 && login.data.token, login.data);
token = login.data.token;

const unique = Date.now().toString().slice(-6);
const register = await call('POST', '/auth/register', {
  username: `tester_${unique}`, password: 'Tester@123', fullName: 'Test User', email: `t${unique}@example.com`,
  mobile: `9${unique}123`, gender: 'M', dob: '1999-01-01',
  address: { line1: 'Street 1', city: 'Pune', state: 'Maharashtra', pincode: '411001' }, ...(await captcha()),
});
check('registration works', register.status === 201 && register.data.user.username === `tester_${unique}`, register.data);
const badRegister = await call('POST', '/auth/register', { username: 'x', password: 'short', ...(await captcha()) });
check('registration validation returns field details', badRegister.status === 422 && badRegister.data.error.details.length > 3, badRegister.data);

const history = await call('GET', '/bookings');
check(`demo user has seeded bookings (${history.data.bookings?.length})`, history.data.bookings?.length >= 3, history.data);

console.log('Booking flow');
const search = await call('GET', `/trains/search?from=MMCT&to=NDLS&date=${date}&classCode=3A`);
const train = search.data.trains.find((t) => t.trainNumber === '12951');
const availability = await call('GET', `/trains/12951/availability?from=MMCT&to=NDLS&date=${date}&classCode=3A&quota=GN`);
check('availability for 6 days', availability.data.days?.length === 6, availability.data);

const bookingInput = {
  trainNumber: train.trainNumber, from: 'MMCT', to: 'NDLS', date, classCode: '3A', quota: 'GN',
  passengers: [
    { name: 'Asha Verma', age: 34, gender: 'F', berthPreference: 'LB', foodChoice: 'VEG' },
    { name: 'Vikram Verma', age: 38, gender: 'M', berthPreference: 'UB', foodChoice: 'NON_VEG' },
    { name: 'Dadi Verma', age: 70, gender: 'F', berthPreference: '', foodChoice: 'NO_FOOD' },
  ],
  infants: [{ name: 'Baby Verma', age: 1, gender: 'F' }],
  contact: { mobile: '9876543210', email: 'asha@example.com' },
  travelInsurance: true,
  paymentMethod: 'UPI',
};

const missingFood = await call('POST', '/bookings/quote', { ...bookingInput, passengers: [{ ...bookingInput.passengers[0], foodChoice: '' }] });
check('food choice required on Rajdhani', missingFood.status === 422 && missingFood.data.error.details?.[0]?.field === 'passengers.0.foodChoice', missingFood.data);

const quote = await call('POST', '/bookings/quote', bookingInput);
check(`quote: ₹${quote.data.fare?.totalAmount} (${quote.data.availability?.label})`, quote.status === 200 && quote.data.fare.totalAmount > 0, quote.data);

const noCaptcha = await call('POST', '/bookings', bookingInput);
check('booking without captcha rejected', noCaptcha.status === 422, noCaptcha.data);

const created = await call('POST', '/bookings', { ...bookingInput, ...(await captcha()) });
check('booking created (pending payment)', created.status === 201 && created.data.booking.status === 'PENDING_PAYMENT', created.data);
const bookingId = created.data.booking.id;

const pay = await call('POST', '/payments/initiate', { bookingId, method: 'CARD' });
check(`payment initiated, amount ₹${pay.data.payment?.amount}`, pay.status === 201, pay.data);
const badOtp = await call('POST', `/payments/${pay.data.payment.id}/complete`, { outcome: 'SUCCESS', otp: '12' });
check('invalid OTP rejected', badOtp.status === 422 && badOtp.data.error.code === 'INVALID_OTP', badOtp.data);
const failed = await call('POST', `/payments/${pay.data.payment.id}/complete`, { outcome: 'FAILURE' });
check('failed payment marks booking PAYMENT_FAILED', failed.data.booking?.status === 'PAYMENT_FAILED', failed.data);

const retry = await call('POST', '/payments/initiate', { bookingId, method: 'UPI' });
check('payment can be retried', retry.status === 201, retry.data);
const paid = await call('POST', `/payments/${retry.data.payment.id}/complete`, { outcome: 'SUCCESS', upiId: 'asha@okaxis' });
const booked = paid.data.booking;
check(`booking confirmed with PNR ${booked?.pnr}`, booked?.status === 'BOOKED' && /^\d{10}$/.test(booked.pnr), paid.data);
console.log(`      ${booked.passengers.map((p) => `${p.name}: ${p.bookingStatus.label}`).join(' | ')}`);

const pnr = await call('GET', `/pnr/${booked.pnr}`);
check('public PNR status works', pnr.status === 200 && pnr.data.passengers.length === 3, pnr.data);
check('PNR status hides passenger names', !JSON.stringify(pnr.data).includes('VERMA'), pnr.data);

const cancelQuote = await call('POST', `/bookings/${booked.pnr}/cancel/quote`, { passengerNos: [3] });
check(`cancellation quote: refund ₹${cancelQuote.data.totalRefund}`, cancelQuote.status === 200, cancelQuote.data);
const cancel = await call('POST', `/bookings/${booked.pnr}/cancel`, { passengerNos: [3] });
check('partial cancellation', cancel.data.booking?.status === 'PARTIALLY_CANCELLED', cancel.data);
const again = await call('POST', `/bookings/${booked.pnr}/cancel`, { passengerNos: [3] });
check('cannot cancel the same passenger twice', again.status === 422, again.data);

console.log('Waitlist promotion');
// Fill a small pool: 1A has only a handful of berths, so book it out and watch RAC/WL promote on cancellation.
const fillDate = addDays(12);
const bookOnce = async (count) => {
  const input = {
    ...bookingInput, date: fillDate, classCode: '2A', infants: [], travelInsurance: false,
    passengers: Array.from({ length: count }, (_, i) => ({ name: `Filler ${String.fromCharCode(65 + i)}`, age: 30, gender: 'M', foodChoice: 'VEG' })),
  };
  const b = await call('POST', '/bookings', { ...input, ...(await captcha()) });
  if (b.status !== 201) return b;
  const p = await call('POST', '/payments/initiate', { bookingId: b.data.booking.id, method: 'UPI' });
  return call('POST', `/payments/${p.data.payment.id}/complete`, { outcome: 'SUCCESS' });
};
let lastResult;
const tickets = [];
for (let i = 0; i < 40; i += 1) {
  lastResult = await bookOnce(6);
  if (lastResult.status !== 200 || lastResult.data.booking.status !== 'BOOKED') break;
  tickets.push(lastResult.data.booking);
  if (lastResult.data.booking.passengers.some((p) => p.bookingStatus.status === 'WL')) break;
}
const cnfTicket = tickets.find((t) => t.passengers.every((p) => p.bookingStatus.status === 'CNF'));
const waitTicket = tickets[tickets.length - 1];
check(`filled pool until waitlist (${tickets.length} tickets)`, waitTicket?.passengers.some((p) => p.bookingStatus.status !== 'CNF'), waitTicket);
if (cnfTicket && waitTicket) {
  console.log(`      before: ${waitTicket.passengers.map((p) => p.currentStatus.label).join(', ')}`);
  await call('POST', `/bookings/${cnfTicket.pnr}/cancel`, { passengerNos: [1, 2, 3, 4, 5, 6] });
  const after = await call('GET', `/bookings/${waitTicket.pnr}`);
  console.log(`      after:  ${after.data.booking.passengers.map((p) => p.currentStatus.label).join(', ')}`);
  const improved = after.data.booking.passengers.some((p, i) => p.currentStatus.label !== waitTicket.passengers[i].currentStatus.label);
  check('waitlisted passengers promoted after cancellation', improved, after.data.booking.passengers);
}

console.log('Quota buckets and waitlist forecast');
// 12951 runs MMCT → BVI → ST → BRC → RTM → KOTA → NDLS; Kota (longest halt) is its remote location.
const bucketCases = [
  ['MMCT', 'NDLS', 'GN'],
  ['MMCT', 'KOTA', 'GN'],
  ['KOTA', 'NDLS', 'RL-KOTA'],
  ['BRC', 'NDLS', 'RS'],
  ['MMCT', 'ST', 'PQ'],
  ['ST', 'RTM', 'PQ'],
];
for (const [from, to, expected] of bucketCases) {
  const res = await call('GET', `/trains/12951/availability?from=${from}&to=${to}&date=${date}&classCode=3A&quota=GN`);
  const got = res.data.days?.[0]?.availability?.quotaBucket;
  check(`${from} → ${to} books from the ${expected} pool`, res.status === 200 && got === expected, res.data.days?.[0]);
}
const forecast = await call('POST', '/forecast/waitlist', { wlType: 'GNWL', position: 12, poolSize: 210, racTotal: 17, daysAhead: 20, classCode: '3A' });
const forecastFar = await call('POST', '/forecast/waitlist', { wlType: 'GNWL', position: 150, poolSize: 210, racTotal: 17, daysAhead: 1, classCode: '3A' });
check(`forecast: GNWL 12 in 3A, 20 days out → ${forecast.data.prediction?.percent}%`, forecast.status === 200 && forecast.data.prediction.probability > 0.5, forecast.data);
check(`forecast: GNWL 150, 1 day out → ${forecastFar.data.prediction?.percent}% (lower)`, forecastFar.data.prediction?.probability < forecast.data.prediction?.probability, forecastFar.data);
const modelCard = await call('GET', '/forecast/model');
check(`model card ${modelCard.data.model?.version} (test AUC ${modelCard.data.model?.metrics?.test?.auc})`, modelCard.status === 200 && modelCard.data.model?.featureNames?.length > 5, modelCard.data);

console.log('Profile & master list');
const profile = await call('PATCH', '/users/me', { occupation: 'Engineer' });
check('profile update', profile.data.user?.occupation === 'Engineer', profile.data);
const master = await call('POST', '/users/me/master-passengers', { name: 'Test Person', age: 40, gender: 'M' });
check('add master passenger', master.status === 201, master.data);
const del = await call('DELETE', `/users/me/master-passengers/${master.data.passenger.id}`);
check('delete master passenger', del.status === 204, del.data);
const schedule = await call('GET', '/trains/20833/schedule');
check('train schedule', schedule.data.stops?.length === 6, schedule.data);

console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
