import crypto from 'node:crypto';
import { z } from 'zod';
import { db } from '../../../06-er-diagram-and-database/src/db.js';
import { notFound } from '../shared/lib/errors.js';
import { parse } from '../shared/lib/validate.js';

// Content for the alert strip on the passenger site. Staff schedule them with an
// optional window; the public endpoint only ever returns what is live right now.

export const SEVERITIES = ['info', 'warning', 'critical'];

const isoTimestamp = z
  .string()
  .refine((v) => !Number.isNaN(Date.parse(v)), 'Use an ISO 8601 timestamp')
  .nullish();

const createSchema = z.object({
  message: z.string().trim().min(5, 'Announcement message must be at least 5 characters').max(300),
  messageHi: z.string().trim().max(300).nullish(),
  severity: z.enum(SEVERITIES, 'Choose info, warning or critical'),
  link: z.string().trim().max(200).nullish(),
  startsAt: isoTimestamp,
  endsAt: isoTimestamp,
  active: z.boolean().default(true),
});

const updateSchema = createSchema.partial();

const publicView = ({ id, severity, message, messageHi, link }) => ({ id, severity, message, messageHi, link });

export function isLive(announcement, now = Date.now()) {
  if (!announcement.active) return false;
  if (announcement.startsAt && Date.parse(announcement.startsAt) > now) return false;
  if (announcement.endsAt && Date.parse(announcement.endsAt) < now) return false;
  return true;
}

export function listPublicAnnouncements() {
  return db.data.announcements.filter((a) => isLive(a)).map(publicView);
}

export function listAnnouncements() {
  return [...db.data.announcements].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function createAnnouncement(actor, input) {
  const data = parse(createSchema, input ?? {});
  const now = new Date().toISOString();
  const announcement = {
    id: crypto.randomUUID(),
    ...data,
    messageHi: data.messageHi ?? null,
    link: data.link ?? null,
    startsAt: data.startsAt ?? now,
    endsAt: data.endsAt ?? null,
    createdBy: actor.username,
    createdAt: now,
    updatedAt: now,
  };
  db.data.announcements.push(announcement);
  db.save();
  return announcement;
}

function find(id) {
  const announcement = db.data.announcements.find((a) => a.id === id);
  if (!announcement) throw notFound('Announcement not found');
  return announcement;
}

export function updateAnnouncement(id, input) {
  const announcement = find(id);
  const data = parse(updateSchema, input ?? {});
  const before = {};
  for (const key of Object.keys(data)) before[key] = announcement[key];
  Object.assign(announcement, data, { updatedAt: new Date().toISOString() });
  db.save();
  return { announcement, before };
}

export function deleteAnnouncement(id) {
  const announcement = find(id);
  db.data.announcements.splice(db.data.announcements.indexOf(announcement), 1);
  db.save();
  return announcement;
}
