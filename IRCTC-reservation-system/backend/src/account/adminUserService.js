import { z } from 'zod';
import { db } from '../../../06-er-diagram-and-database/src/db.js';
import { forbidden, notFound } from '../shared/lib/errors.js';
import { parse } from '../shared/lib/validate.js';
import { ROLES, USER_STATUSES, publicUser } from './userService.js';
import { bookingListItem, pageSchema, paginate, round2, sortItems } from '../staff-console/adminShared.js';

const listSchema = pageSchema.extend({
  q: z.string().trim().optional(),
  status: z.enum(USER_STATUSES).optional(),
  role: z.enum(ROLES).optional(),
});

const patchSchema = z
  .object({
    status: z.enum(USER_STATUSES, 'Status must be ACTIVE or BLOCKED').optional(),
    role: z.enum(ROLES, 'Role must be passenger, staff or admin').optional(),
    note: z.string().trim().max(200).optional(),
  })
  .refine((v) => v.status || v.role, 'Nothing to update');

const bookingsOf = (userId) => db.data.bookings.filter((b) => b.userId === userId);

function listRow(user) {
  const bookings = bookingsOf(user.id);
  const last = bookings.reduce((latest, b) => {
    const at = b.bookedAt ?? b.createdAt;
    return !latest || at > latest ? at : latest;
  }, null);
  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    email: user.email,
    mobile: user.mobile,
    role: user.role,
    status: user.status,
    bookings: bookings.length,
    lastBookingAt: last,
    createdAt: user.createdAt,
  };
}

const SORTS = {
  createdAt: (u) => u.createdAt,
  username: (u) => u.username,
  fullName: (u) => u.fullName,
  bookings: (u) => u.bookings,
  lastBookingAt: (u) => u.lastBookingAt,
};

export function listUsers(query) {
  const q = parse(listSchema, query ?? {});
  const needle = q.q?.toLowerCase();
  const rows = db.data.users
    .filter((u) => (!q.status || u.status === q.status) && (!q.role || u.role === q.role))
    .map(listRow)
    .filter((row) =>
      !needle ||
      [row.username, row.fullName, row.email, row.mobile].some((v) => String(v ?? '').toLowerCase().includes(needle)),
    );
  return paginate(sortItems(rows, q.sort, SORTS, 'createdAt:desc'), q);
}

export function findUser(id) {
  const user = db.data.users.find((u) => u.id === id || u.username === id);
  if (!user) throw notFound('User not found');
  return user;
}

export function getUserDetail(id) {
  const user = findUser(id);
  const bookings = bookingsOf(user.id).sort((a, b) => (b.bookedAt ?? b.createdAt).localeCompare(a.bookedAt ?? a.createdAt));
  const cancelled = bookings.filter((b) => ['CANCELLED', 'PARTIALLY_CANCELLED'].includes(b.status)).length;
  const spent = bookings
    .filter((b) => b.status !== 'EXPIRED' && b.status !== 'PENDING_PAYMENT' && b.status !== 'PAYMENT_FAILED')
    .reduce((sum, b) => sum + b.fare.totalAmount - b.refundTotal, 0);

  return {
    user: publicUser(user),
    masterPassengers: db.data.masterPassengers.filter((p) => p.userId === user.id).map(({ userId, ...rest }) => rest),
    bookings: bookings.slice(0, 10).map(bookingListItem),
    stats: { bookings: bookings.length, spent: round2(spent), cancelled },
  };
}

export function updateUser(actor, id, input) {
  const user = findUser(id);
  const data = parse(patchSchema, input ?? {});
  const before = { status: user.status, role: user.role };
  const changes = [];

  if (data.status && data.status !== user.status) {
    user.status = data.status;
    changes.push({ action: 'USER_STATUS_CHANGED', from: before.status, to: data.status });
  }
  if (data.role && data.role !== user.role) {
    if (actor.role !== 'admin') throw forbidden('Only an administrator can change a user role.');
    user.role = data.role;
    changes.push({ action: 'USER_ROLE_CHANGED', from: before.role, to: data.role });
  }
  if (data.note) user.staffNote = data.note;
  db.save();
  return { user: publicUser(user), changes, note: data.note ?? null };
}
