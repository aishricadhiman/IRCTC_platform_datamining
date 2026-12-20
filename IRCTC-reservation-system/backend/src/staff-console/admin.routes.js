import { Router } from 'express';
import { z } from 'zod';
import { parse } from '../shared/lib/validate.js';
import { requireAuth, requireStaff } from '../shared/middleware/auth.js';
import { buildExport, buildOverview, occupancyReport, revenueReport } from './adminReportService.js';
import { AUDIT_ACTIONS, listAudit, recordAudit } from './auditService.js';
import {
  createAnnouncement,
  deleteAnnouncement,
  listAnnouncements,
  updateAnnouncement,
} from './announcementService.js';
import { pageSchema, paginate } from './adminShared.js';

// Staff endpoints that belong to the console itself: the overview dashboard,
// reports, announcements and the audit log. Mounted at /api/admin.
//
// The rest of /api/admin lives with the data it changes:
//   bookings, trains → 04-reservation-quota-seat-allotment/src/admin/admin.routes.js
//   users            → backend/src/account/adminUsers.routes.js
//   payments         → 07-payment-gateway/src/adminPayments.routes.js

const router = Router();
router.use(['/overview', '/reports', '/announcements', '/audit'], requireAuth, requireStaff);

router.get('/overview', (req, res) => {
  res.json(buildOverview(req.query));
});

// --- Reports ----------------------------------------------------------------

router.get('/reports/revenue', (req, res) => {
  res.json(revenueReport(req.query));
});

router.get('/reports/occupancy', (req, res) => {
  res.json(occupancyReport(req.query));
});

router.get('/reports/export', (req, res) => {
  const { filename, csv } = buildExport(req.query);
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(csv);
});

// --- Announcements ----------------------------------------------------------

router.get('/announcements', (_req, res) => {
  res.json({ announcements: listAnnouncements() });
});

router.post('/announcements', (req, res) => {
  const announcement = createAnnouncement(req.user, req.body ?? {});
  recordAudit(req.user, 'ANNOUNCEMENT_CREATED', `announcement:${announcement.id}`, announcement.message, { severity: announcement.severity });
  res.status(201).json({ announcement });
});

router.patch('/announcements/:id', (req, res) => {
  const { announcement, before } = updateAnnouncement(req.params.id, req.body ?? {});
  recordAudit(req.user, 'ANNOUNCEMENT_UPDATED', `announcement:${announcement.id}`, `Updated ${Object.keys(before).join(', ') || 'announcement'}`, {
    before,
    after: Object.fromEntries(Object.keys(before).map((k) => [k, announcement[k]])),
  });
  res.json({ announcement });
});

router.delete('/announcements/:id', (req, res) => {
  const announcement = deleteAnnouncement(req.params.id);
  recordAudit(req.user, 'ANNOUNCEMENT_DELETED', `announcement:${announcement.id}`, announcement.message, { severity: announcement.severity });
  res.status(204).end();
});

// --- Audit log --------------------------------------------------------------

const auditSchema = pageSchema.extend({
  actor: z.string().trim().optional(),
  action: z.enum(AUDIT_ACTIONS).optional(),
  from: z.string().trim().optional(),
  to: z.string().trim().optional(),
});

router.get('/audit', (req, res) => {
  const q = parse(auditSchema, req.query ?? {});
  res.json(paginate(listAudit(q), q));
});

export default router;
