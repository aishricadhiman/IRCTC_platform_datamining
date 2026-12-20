// End-to-end API smoke test for the staff console (docs/ADMIN_API.md).
// Start the server with CAPTCHA_DEBUG=1 (so the test can read captcha answers), then:
//   API_URL=http://localhost:5050/api node scripts/admin-smoke-test.mjs

const API = process.env.API_URL ?? 'http://localhost:5050/api';
let token = null;
let failures = 0;

async function raw(method, path, body, asToken = token) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(asToken ? { Authorization: `Bearer ${asToken}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, headers: res.headers, text: await res.text() };
}

async function call(method, path, body, asToken = token) {
  const res = await raw(method, path, body, asToken);
  return { status: res.status, headers: res.headers, data: res.text ? JSON.parse(res.text) : null };
}

// Re-reads until `ok` holds. In the microservices, a change made by one service
// reaches another service's copy of the data a few milliseconds later (eventual
// consistency); in the monolith the first read already passes.
async function eventually(read, ok, timeoutMs = 3000) {
  const end = Date.now() + timeoutMs;
  let result = await read();
  while (!ok(result) && Date.now() < end) {
    await new Promise((resolve) => setTimeout(resolve, 50));
    result = await read();
  }
  return result;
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
  const { data } = await call('GET', '/auth/captcha', null, null);
  if (!data.answer) throw new Error('Start the server with CAPTCHA_DEBUG=1 to run this test');
  return { captchaId: data.captchaId, captchaText: data.answer };
}

const login = async (username, password) => call('POST', '/auth/login', { username, password, ...(await captcha()) }, null);

console.log('Roles');
const passengerLogin = await login('demo', 'Demo@1234');
check('passenger login returns role', passengerLogin.status === 200 && passengerLogin.data.user.role === 'passenger', passengerLogin.data.user);
const passengerToken = passengerLogin.data.token;

const staffLogin = await login('counter1', 'Counter@1234');
check('staff login returns role staff', staffLogin.status === 200 && staffLogin.data.user.role === 'staff', staffLogin.data.user);
const staffToken = staffLogin.data.token;

const adminLogin = await login('admin', 'Admin@1234');
check('admin login returns role admin', adminLogin.status === 200 && adminLogin.data.user.role === 'admin', adminLogin.data.user);
token = adminLogin.data.token;

const me = await call('GET', '/auth/me');
check('GET /auth/me carries the role', me.data.user?.role === 'admin', me.data);

const denied = await call('GET', '/admin/overview', null, passengerToken);
check('passenger token is refused with 403 FORBIDDEN', denied.status === 403 && denied.data.error.code === 'FORBIDDEN', denied.data);
const anonymous = await call('GET', '/admin/overview', null, null);
check('anonymous request is refused with 401', anonymous.status === 401, anonymous.data);
const staffEdit = await call('PATCH', '/admin/trains/12951', { remarks: 'nope' }, staffToken);
check('staff cannot make admin-only edits', staffEdit.status === 403, staffEdit.data);

console.log('Overview');
const overview = await call('GET', '/admin/overview');
const kpis = overview.data.kpis ?? {};
const kpiKeys = ['bookings', 'revenue', 'passengers', 'cancellations', 'refundsDue', 'failedPayments', 'occupancyPct', 'waitlistedPax'];
check('overview returns every documented KPI', overview.status === 200 && kpiKeys.every((k) => kpis[k] && typeof kpis[k].value === 'number'), kpis);
check('bookingsByHour has 24 buckets', overview.data.bookingsByHour?.length === 24, overview.data.bookingsByHour);
// Today's chart can only have as many busy hours as have passed (at 01:30 IST there are two).
const hoursSoFar = new Date(Date.now() + 5.5 * 3600e3).getUTCHours() + 1;
const wantedHours = Math.min(6, hoursSoFar);
check(`hourly chart has shape (>=${wantedHours} non-empty hours)`, overview.data.bookingsByHour.filter((h) => h.bookings > 0).length >= wantedHours, overview.data.bookingsByHour);
check(`revenueByClass (${overview.data.revenueByClass?.length} classes)`, overview.data.revenueByClass?.length >= 3, overview.data.revenueByClass);
check('statusSplit covers CNF/RAC/WL/CAN', overview.data.statusSplit?.length === 4, overview.data.statusSplit);
check(`topRoutes (${overview.data.topRoutes?.length})`, overview.data.topRoutes?.length >= 3, overview.data.topRoutes);
check('recentBookings returns at most 8 rows', overview.data.recentBookings?.length > 0 && overview.data.recentBookings.length <= 8, overview.data.recentBookings?.length);
check('alerts are shaped { id, severity, title, detail, action }', overview.data.alerts.every((a) => a.id && a.severity && a.title && a.detail && a.action), overview.data.alerts);
const yesterday = await call('GET', `/admin/overview?date=${addDays(-1)}`);
check('overview accepts an explicit date', yesterday.status === 200 && yesterday.data.date === addDays(-1), yesterday.data.date);
console.log(`      today: ${kpis.bookings.value} bookings, ₹${kpis.revenue.value}, occupancy ${kpis.occupancyPct.value}%, ${overview.data.alerts.length} alert(s)`);

console.log('Bookings');
const bookings = await call('GET', '/admin/bookings?pageSize=5');
check(`booking list paginates (${bookings.data.total} total)`, bookings.status === 200 && bookings.data.items.length === 5 && bookings.data.pageSize === 5, bookings.data);
const listFields = ['id', 'pnr', 'status', 'trainNumber', 'trainName', 'from', 'to', 'journeyDate', 'classCode', 'quota', 'passengers', 'cnf', 'rac', 'wl', 'amount', 'paymentStatus', 'paymentMethod', 'user', 'bookedAt', 'chartPrepared'];
check('list item matches the documented shape', listFields.every((f) => f in bookings.data.items[0]), Object.keys(bookings.data.items[0]));
check('summary covers the whole filter, not the page', bookings.data.summary?.bookings === bookings.data.total, bookings.data.summary);
const confirmed = await call('GET', `/admin/bookings?status=CONFIRMED&from=${addDays(5)}&pageSize=100&sort=journeyDate:asc`);
check(`status + journey-date filter (${confirmed.data.total} confirmed departures from ${addDays(5)})`, confirmed.status === 200 && confirmed.data.items.every((b) => b.status === 'CONFIRMED'), confirmed.data.summary);
const byTrain = await call('GET', '/admin/bookings?trainNumber=12951&classCode=3A');
check('train + class filter', byTrain.status === 200 && byTrain.data.items.every((b) => b.trainNumber === '12951' && b.classCode === '3A'), byTrain.data.items?.[0]);
const bookedRange = await call('GET', `/admin/bookings?bookedFrom=${addDays(-3)}&bookedTo=${addDays(0)}`);
check(`booked-date range (${bookedRange.data.total} in the last 3 days)`, bookedRange.status === 200 && bookedRange.data.total > 0, bookedRange.data.summary);
const badStatus = await call('GET', '/admin/bookings?status=NOPE');
check('unknown status is rejected with 422', badStatus.status === 422 && badStatus.data.error.code === 'VALIDATION_ERROR', badStatus.data);

const target = confirmed.data.items.find((b) => b.pnr && b.passengers >= 2 && b.cnf >= 2);
check('found a confirmed multi-passenger ticket to work on', Boolean(target), confirmed.data.items?.[0]);
const searched = await call('GET', `/admin/bookings?q=${target.pnr}`);
check('free-text search finds a PNR', searched.data.total === 1 && searched.data.items[0].pnr === target.pnr, searched.data);

const detail = await call('GET', `/admin/bookings/${target.pnr}`);
const booking = detail.data.booking;
check('booking detail adds user, payments, refunds, timeline, permissions',
  detail.status === 200 && booking.user?.username && Array.isArray(booking.payments) && Array.isArray(booking.refunds) && booking.timeline.length > 0 && 'canCancel' in booking.permissions,
  Object.keys(booking ?? {}));
const missing = await call('GET', '/admin/bookings/0000000000');
check('unknown PNR returns 404', missing.status === 404, missing.data);

console.log('Cancel and refund');
const quote = await call('POST', `/admin/bookings/${target.pnr}/cancel/quote`, { passengerNos: [1] });
check(`cancellation quote: fare ₹${quote.data.totalFare} → refund ₹${quote.data.totalRefund}`, quote.status === 200 && quote.data.totalRefund >= 0, quote.data);
const noReason = await call('POST', `/admin/bookings/${target.pnr}/cancel`, { passengerNos: [1] });
check('cancellation without a reason is rejected', noReason.status === 422, noReason.data);
const cancelled = await call('POST', `/admin/bookings/${target.pnr}/cancel`, { passengerNos: [1], reason: 'Passenger request at PRS counter' });
check('staff cancellation returns the updated booking', cancelled.status === 200 && ['PARTIALLY_CANCELLED', 'CANCELLED'].includes(cancelled.data.booking.status), cancelled.data.booking?.status);
check('cancelled passenger shows CAN', cancelled.data.booking.passengers[0].currentStatus.status === 'CAN', cancelled.data.booking.passengers[0]);

// The refund is recorded by the payment module (event booking.refund-due).
const afterCancel = await eventually(
  () => call('GET', `/admin/bookings/${target.pnr}`),
  (r) => r.data.booking?.refunds.length > 0 && r.data.booking.permissions.canRefund,
);
check('detail now exposes a refund and canRefund', afterCancel.data.booking.refunds.length > 0 && afterCancel.data.booking.permissions.canRefund, afterCancel.data.booking.permissions);
const paymentId = afterCancel.data.booking.payments.at(-1).id;
const overRefund = await call('POST', `/admin/payments/${paymentId}/refund`, { amount: 9_999_999 });
check('refund larger than the amount due is rejected', overRefund.status === 422 && overRefund.data.error.code === 'REFUND_EXCEEDS_DUE', overRefund.data);
const refunded = await call('POST', `/admin/payments/${paymentId}/refund`, { note: 'Settled to original UPI handle' });
check(`refund settled (₹${refunded.data.payment?.refundAmount})`, refunded.status === 200 && refunded.data.payment.refundStatus === 'SETTLED' && refunded.data.payment.status === 'REFUNDED', refunded.data);
const refundAgain = await call('POST', `/admin/payments/${paymentId}/refund`, {});
check('a settled refund cannot be settled twice', refundAgain.status === 422, refundAgain.data);

const resent = await call('POST', `/admin/bookings/${target.pnr}/resend`, { channel: 'email' });
check(`e-ticket resent to ${resent.data.to}`, resent.status === 200 && resent.data.sent === true && resent.data.channel === 'email', resent.data);
const badChannel = await call('POST', `/admin/bookings/${target.pnr}/resend`, { channel: 'pigeon' });
check('unknown resend channel is rejected', badChannel.status === 422, badChannel.data);

console.log('Trains and inventory');
const trains = await call('GET', '/admin/trains?pageSize=5');
check(`train list (${trains.data.total} trains)`, trains.status === 200 && trains.data.items.length === 5, trains.data);
const trainFields = ['number', 'name', 'type', 'from', 'to', 'departure', 'arrival', 'runsOn', 'classes', 'status', 'distanceKm', 'next7'];
check('train list item matches the documented shape', trainFields.every((f) => f in trains.data.items[0]), Object.keys(trains.data.items[0]));
check('next7 reports load', typeof trains.data.items[0].next7.occupancyPct === 'number', trains.data.items[0].next7);
const trainSearch = await call('GET', '/admin/trains?q=RAJDHANI');
check(`train search (${trainSearch.data.total} matches)`, trainSearch.data.total > 0, trainSearch.data.total);

const trainNumber = target.trainNumber;
const trainDetail = await call('GET', `/admin/trains/${trainNumber}`);
check('train detail returns train, schedule, classes, inventory, upcomingDates',
  trainDetail.status === 200 && trainDetail.data.schedule.length > 1 && trainDetail.data.inventory.length > 0 && trainDetail.data.upcomingDates.length > 0,
  Object.keys(trainDetail.data));
const unknownTrain = await call('GET', '/admin/trains/99999');
check('unknown train returns 404', unknownTrain.status === 404, unknownTrain.data);

const patched = await call('PATCH', `/admin/trains/${trainNumber}`, { status: 'DIVERTED', remarks: 'Diverted via Bhopal for track doubling' });
check('admin can edit a train', patched.status === 200 && patched.data.train.status === 'DIVERTED' && patched.data.train.remarks.includes('Bhopal'), patched.data.train);
const restored = await call('PATCH', `/admin/trains/${trainNumber}`, { status: 'RUNNING', remarks: null });
check('train edit can be reverted', restored.data.train.status === 'RUNNING', restored.data.train);
const badPatch = await call('PATCH', `/admin/trains/${trainNumber}`, { status: 'FLYING' });
check('unknown train status is rejected', badPatch.status === 422, badPatch.data);

const slot = trainDetail.data.inventory.find((row) => row.booked > 0) ?? trainDetail.data.inventory[0];
const tooSmall = await call('PATCH', `/admin/trains/${trainNumber}/inventory`, { date: slot.date, classCode: slot.classCode, quota: slot.quota, total: Math.max(0, slot.booked - 1) });
check('total below seats already booked returns 422 INVENTORY_BELOW_BOOKED',
  slot.booked === 0 || (tooSmall.status === 422 && tooSmall.data.error.code === 'INVENTORY_BELOW_BOOKED'), tooSmall.data);
const inventory = await call('PATCH', `/admin/trains/${trainNumber}/inventory`, { date: slot.date, classCode: slot.classCode, quota: slot.quota, total: slot.total, racSeats: 12, wlLimit: 40 });
check(`inventory edited (${slot.classCode}/${slot.quota} on ${slot.date}: rac 12, wl limit 40)`,
  inventory.status === 200 && inventory.data.after.racTotal === 12 && inventory.data.after.wlLimit === 40, inventory.data);

// Chart a departure that actually has a waiting list, so the promotion logic runs.
const waitlisted = (await call('GET', '/admin/bookings?status=CONFIRMED&pageSize=100&sort=journeyDate:asc')).data.items.find((b) => b.wl > 0);
check('found a waitlisted ticket to chart', Boolean(waitlisted), waitlisted);
const chartTrain = waitlisted.trainNumber;
const chartDetail = await call('GET', `/admin/trains/${chartTrain}`);
const chartRow = chartDetail.data.inventory.find((r) => !r.charted && r.wl > 0) ?? chartDetail.data.inventory.find((r) => !r.charted);
const chart = await call('POST', `/admin/trains/${chartTrain}/chart`, { date: chartRow.date });
check(`chart prepared for ${chartTrain} on ${chartRow.date} (RAC→CNF ${chart.data.promoted?.racToCnf}, WL→CNF ${chart.data.promoted?.wlToCnf}, WL→RAC ${chart.data.promoted?.wlToRac}, quota released ${chart.data.promoted?.quotaReleased}, dropped ${chart.data.droppedWl})`,
  // A waitlisted passenger is either confirmed (released quota berths), moved to RAC or dropped.
  chart.status === 200 && typeof chart.data.promoted.racToCnf === 'number' && typeof chart.data.promoted.wlToRac === 'number'
    && chart.data.droppedWl + chart.data.promoted.wlToCnf + chart.data.promoted.wlToRac >= (chartRow.wl > 0 ? 1 : 0), chart.data);
const chartedAgain = await call('GET', `/admin/trains/${chartTrain}`);
check('the date is now marked charted', chartedAgain.data.inventory.find((r) => r.date === chartRow.date)?.charted === true, chartRow);
const chartTwice = await call('POST', `/admin/trains/${chartTrain}/chart`, { date: chartRow.date });
check('the same chart cannot be prepared twice', chartTwice.status === 422 && chartTwice.data.error.code === 'CHART_ALREADY_PREPARED', chartTwice.data);
const badChartDate = await call('POST', `/admin/trains/${chartTrain}/chart`, { date: 'next tuesday' });
check('charting a malformed date is rejected', badChartDate.status === 422 && badChartDate.data.error.code === 'VALIDATION_ERROR', badChartDate.data);
// 12909 runs Tue/Thu/Sat, so the next Monday is guaranteed to be an off day.
const DAY_CODES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const partTime = (await call('GET', '/admin/trains/12909')).data.train;
const offDate = Array.from({ length: 10 }, (_, i) => addDays(i + 1)).find(
  (d) => !partTime.runsOn.includes(DAY_CODES[new Date(`${d}T00:00:00Z`).getUTCDay()]),
);
const offDay = await call('POST', '/admin/trains/12909/chart', { date: offDate });
check(`charting ${offDate}, a day 12909 does not run, is rejected`, offDay.status === 422 && offDay.data.error.code === 'NOT_RUNNING', offDay.data);

console.log('Users');
const users = await call('GET', '/admin/users?pageSize=10');
check(`user list (${users.data.total} accounts)`, users.status === 200 && users.data.items.length === 10, users.data);
const userFields = ['id', 'username', 'fullName', 'email', 'mobile', 'role', 'status', 'bookings', 'lastBookingAt', 'createdAt'];
check('user list item matches the documented shape', userFields.every((f) => f in users.data.items[0]), Object.keys(users.data.items[0]));
const blockedList = await call('GET', '/admin/users?status=BLOCKED');
check(`blocked accounts are seeded (${blockedList.data.total})`, blockedList.data.total >= 2, blockedList.data.total);
const userSearch = await call('GET', '/admin/users?q=demo');
check('user search by username', userSearch.data.items.some((u) => u.username === 'demo'), userSearch.data.items);

const demoUser = userSearch.data.items.find((u) => u.username === 'demo');
const userDetail = await call('GET', `/admin/users/${demoUser.id}`);
check('user detail returns profile, masterPassengers, bookings and stats',
  userDetail.status === 200 && userDetail.data.user.username === 'demo' && userDetail.data.masterPassengers.length > 0 && userDetail.data.bookings.length > 0 && typeof userDetail.data.stats.spent === 'number',
  Object.keys(userDetail.data));
check('user detail returns at most 10 bookings', userDetail.data.bookings.length <= 10, userDetail.data.bookings.length);

// Only seeded passengers share the known demo password; accounts registered by
// the passenger smoke test (which may have run against this same database) do
// not, so pick one whose sign-in actually works.
let victim = null;
for (const candidate of users.data.items.filter((u) => u.role === 'passenger' && u.status === 'ACTIVE' && u.username !== 'demo')) {
  const attempt = await login(candidate.username, 'Travel@1234');
  if (attempt.status === 200) {
    victim = candidate;
    break;
  }
}
if (!victim) throw new Error('no seeded passenger account could sign in');
const victimToken = (await login(victim.username, 'Travel@1234')).data.token;
check(`seeded passenger ${victim.username} can sign in before being blocked`, Boolean(victimToken));
const blocked = await call('PATCH', `/admin/users/${victim.id}`, { status: 'BLOCKED', note: 'Repeated chargebacks' });
check(`user ${victim.username} blocked`, blocked.status === 200 && blocked.data.user.status === 'BLOCKED', blocked.data.user);
const blockedCall = await call('GET', '/bookings', null, victimToken);
check('the blocked account\'s next API call fails with 403 ACCOUNT_BLOCKED', blockedCall.status === 403 && blockedCall.data.error.code === 'ACCOUNT_BLOCKED', blockedCall.data);
const blockedLogin = await login(victim.username, 'Travel@1234');
check('a blocked account cannot log in again', blockedLogin.status === 403 && blockedLogin.data.error.code === 'ACCOUNT_BLOCKED', blockedLogin.data);
const unblocked = await call('PATCH', `/admin/users/${victim.id}`, { status: 'ACTIVE' });
check('user unblocked again', unblocked.data.user.status === 'ACTIVE', unblocked.data.user);
const promoted = await call('PATCH', `/admin/users/${victim.id}`, { role: 'staff' });
check('admin can change a role', promoted.data.user?.role === 'staff', promoted.data);
await call('PATCH', `/admin/users/${victim.id}`, { role: 'passenger' });
const staffRoleChange = await call('PATCH', `/admin/users/${victim.id}`, { role: 'admin' }, staffToken);
check('staff cannot change roles', staffRoleChange.status === 403, staffRoleChange.data);

console.log('Payments');
const payments = await call('GET', '/admin/payments?pageSize=10');
const paymentFields = ['id', 'bookingId', 'pnr', 'method', 'status', 'amount', 'refundAmount', 'gatewayRef', 'createdAt', 'completedAt', 'user'];
check(`payment list (${payments.data.total})`, payments.status === 200 && paymentFields.every((f) => f in payments.data.items[0]), Object.keys(payments.data.items?.[0] ?? {}));
const failedPayments = await call('GET', '/admin/payments?status=FAILED');
check(`failed payments are seeded (${failedPayments.data.total})`, failedPayments.data.total > 0 && failedPayments.data.items.every((p) => p.status === 'FAILED'), failedPayments.data.total);
const upiPayments = await call('GET', `/admin/payments?method=UPI&from=${addDays(-21)}&to=${addDays(0)}`);
check(`UPI payments in the last 21 days (${upiPayments.data.total})`, upiPayments.data.total > 0 && upiPayments.data.items.every((p) => p.method === 'UPI'), upiPayments.data.total);
const summary = await call('GET', `/admin/payments/summary?from=${addDays(-21)}&to=${addDays(0)}`);
check(`payments summary: collected ₹${summary.data.collected}, refunded ₹${summary.data.refunded}, net ₹${summary.data.net}, ${summary.data.failedCount} failed`,
  summary.status === 200 && summary.data.collected > 0 && summary.data.byMethod.length === 4, summary.data);
check('every payment method appears in byMethod', summary.data.byMethod.every((m) => typeof m.count === 'number'), summary.data.byMethod);

console.log('Reports');
const revenue = await call('GET', `/admin/reports/revenue?from=${addDays(-20)}&to=${addDays(0)}&interval=day`);
check(`revenue by day (${revenue.data.series?.length} buckets, ₹${revenue.data.totals?.revenue})`,
  revenue.status === 200 && revenue.data.series.length === 21 && revenue.data.totals.net === Math.round((revenue.data.totals.revenue - revenue.data.totals.refunds) * 100) / 100,
  revenue.data.totals);
check('daily series has shape (>=10 days with bookings)', revenue.data.series.filter((s) => s.bookings > 0).length >= 10, revenue.data.series.map((s) => s.bookings));
const weekly = await call('GET', `/admin/reports/revenue?from=${addDays(-20)}&to=${addDays(0)}&interval=week`);
check(`revenue by week (${weekly.data.series?.length} buckets)`, weekly.status === 200 && weekly.data.series.length >= 3 && weekly.data.series.length <= 5, weekly.data.series);

for (const groupBy of ['route', 'class', 'train']) {
  const occupancy = await call('GET', `/admin/reports/occupancy?from=${addDays(-21)}&to=${addDays(45)}&groupBy=${groupBy}`);
  const row = occupancy.data.rows?.[0];
  check(`occupancy by ${groupBy} (${occupancy.data.rows?.length} rows, top ${row?.key} at ${row?.occupancyPct}%)`,
    occupancy.status === 200 && row && ['key', 'label', 'capacity', 'booked', 'occupancyPct', 'waitlisted'].every((f) => f in row), row);
}

for (const type of ['bookings', 'payments', 'occupancy']) {
  const csv = await raw('GET', `/admin/reports/export?type=${type}&from=${addDays(-21)}&to=${addDays(0)}`);
  const lines = csv.text.trim().split('\n');
  check(`CSV export of ${type} (${lines.length - 1} rows, ${csv.headers.get('content-type')})`,
    csv.status === 200 && csv.headers.get('content-type').startsWith('text/csv') && /attachment; filename=".+\.csv"/.test(csv.headers.get('content-disposition') ?? '') && lines.length > 1,
    { disposition: csv.headers.get('content-disposition'), head: lines[0] });
}
const badExport = await call('GET', '/admin/reports/export?type=trains');
check('unknown export type is rejected', badExport.status === 422, badExport.data);

console.log('Announcements');
const seededPublic = await call('GET', '/announcements', null, null);
check(`public announcements are readable without a token (${seededPublic.data?.length} live)`, seededPublic.status === 200 && seededPublic.data.length >= 3, seededPublic.data);
check('public payload only exposes { id, severity, message, messageHi, link }',
  seededPublic.data.every((a) => Object.keys(a).sort().join() === 'id,link,message,messageHi,severity'), Object.keys(seededPublic.data[0]));

const created = await call('POST', '/admin/announcements', { message: 'Smoke test notice: platform 5 at New Delhi is closed.', messageHi: 'नई दिल्ली पर प्लेटफॉर्म 5 बंद है।', severity: 'warning', link: '/pnr-status' });
check('announcement created', created.status === 201 && created.data.announcement.createdBy === 'admin', created.data);
const announcementId = created.data.announcement.id;
const invalid = await call('POST', '/admin/announcements', { message: 'hi', severity: 'panic' });
check('invalid announcement is rejected', invalid.status === 422, invalid.data);

const allAnnouncements = await call('GET', '/admin/announcements');
const row = allAnnouncements.data.announcements.find((a) => a.id === announcementId);
check('admin listing includes active, startsAt, endsAt, createdBy, updatedAt',
  allAnnouncements.status === 200 && ['active', 'startsAt', 'endsAt', 'createdBy', 'updatedAt'].every((f) => f in row), row);
const livePublic = await call('GET', '/announcements', null, null);
check('the new announcement is live on the public endpoint', livePublic.data.some((a) => a.id === announcementId), livePublic.data);

const updated = await call('PATCH', `/admin/announcements/${announcementId}`, { severity: 'critical', active: false });
check('announcement updated', updated.status === 200 && updated.data.announcement.severity === 'critical' && updated.data.announcement.active === false, updated.data);
const hidden = await call('GET', '/announcements', null, null);
check('deactivating hides it from the public endpoint', !hidden.data.some((a) => a.id === announcementId), hidden.data);
const removed = await call('DELETE', `/admin/announcements/${announcementId}`);
check('announcement deleted', removed.status === 204, removed.data);
const goneAgain = await call('DELETE', `/admin/announcements/${announcementId}`);
check('deleting twice returns 404', goneAgain.status === 404, goneAgain.data);

console.log('Audit log');
const audit = await call('GET', '/admin/audit?pageSize=100');
check(`audit log has entries (${audit.data.total})`, audit.status === 200 && audit.data.total > 0, audit.data.total);
check('audit entry shape { id, at, actor, action, target, summary, meta }',
  ['id', 'at', 'actor', 'action', 'target', 'summary', 'meta'].every((f) => f in audit.data.items[0]), audit.data.items[0]);
const logged = new Set(audit.data.items.map((e) => e.action));
const expectedActions = ['BOOKING_CANCELLED', 'REFUND_SETTLED', 'TRAIN_UPDATED', 'INVENTORY_UPDATED', 'CHART_PREPARED', 'USER_STATUS_CHANGED', 'USER_ROLE_CHANGED', 'ANNOUNCEMENT_CREATED', 'ANNOUNCEMENT_UPDATED', 'ANNOUNCEMENT_DELETED', 'TICKET_RESENT'];
check(`every documented action was logged (${[...logged].length} kinds)`, expectedActions.every((a) => logged.has(a)), expectedActions.filter((a) => !logged.has(a)));
const byActor = await call('GET', '/admin/audit?actor=admin');
check(`audit filter by actor (${byActor.data.total})`, byActor.data.total > 0 && byActor.data.items.every((e) => e.actor.username === 'admin'), byActor.data.total);
const byAction = await call('GET', '/admin/audit?action=CHART_PREPARED');
check(`audit filter by action (${byAction.data.total})`, byAction.data.total > 0 && byAction.data.items.every((e) => e.action === 'CHART_PREPARED'), byAction.data.total);
const byDate = await call('GET', `/admin/audit?from=${addDays(-30)}&to=${addDays(0)}`);
check(`audit filter by date range (${byDate.data.total})`, byDate.data.total > 0, byDate.data.total);

console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
