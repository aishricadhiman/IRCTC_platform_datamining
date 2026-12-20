import crypto from 'node:crypto';
import { db } from '../../../06-er-diagram-and-database/src/db.js';
import { publish, subscribe } from '../../../05-redis-and-service-sync/src/bus.js';
import { EVENTS } from '../../../05-redis-and-service-sync/src/events.js';
import { istDay } from './adminShared.js';

// Every state-changing staff action lands here: who did what, to which record,
// and a small diff so the console can show "₹0 → ₹1,240" style detail.
//
// Staff actions happen in several services (bookings in reservation, refunds in
// payment, blocking in user), but the log belongs to the console. So recording
// is an event; the console stores it.

export const AUDIT_ACTIONS = [
  'BOOKING_CANCELLED',
  'REFUND_SETTLED',
  'TRAIN_UPDATED',
  'INVENTORY_UPDATED',
  'CHART_PREPARED',
  'USER_STATUS_CHANGED',
  'USER_ROLE_CHANGED',
  'ANNOUNCEMENT_CREATED',
  'ANNOUNCEMENT_UPDATED',
  'ANNOUNCEMENT_DELETED',
  'TICKET_RESENT',
  'MODEL_RETRAINED',
];

export function recordAudit(actor, action, target, summary, meta = {}) {
  const entry = {
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    actor: { id: actor.id, username: actor.username, role: actor.role },
    action,
    target,
    summary,
    meta,
  };
  publish(EVENTS.AUDIT_RECORDED, entry);
  return entry;
}

export function storeAuditEntry(entry) {
  if (db.data.auditLog.some((e) => e.id === entry.id)) return;
  db.data.auditLog.push(entry);
  db.save();
}

export function registerAuditSubscriptions() {
  subscribe(EVENTS.AUDIT_RECORDED, storeAuditEntry);
}

export function listAudit({ actor, action, from, to }) {
  return db.data.auditLog
    .filter((entry) => {
      if (actor && entry.actor.username !== actor && entry.actor.id !== actor) return false;
      if (action && entry.action !== action) return false;
      const day = istDay(entry.at);
      if (from && day < from) return false;
      if (to && day > to) return false;
      return true;
    })
    .sort((a, b) => b.at.localeCompare(a.at));
}
