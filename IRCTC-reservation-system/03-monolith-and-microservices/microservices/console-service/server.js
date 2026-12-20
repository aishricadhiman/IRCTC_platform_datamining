import './env.js';
import consoleAdminRouter from '../../../backend/src/staff-console/admin.routes.js';
import announcementsRouter from '../../../backend/src/staff-console/announcements.routes.js';
import { registerAuditSubscriptions } from '../../../backend/src/staff-console/auditService.js';
import { adminLiveRouter, liveRouter, registerLiveSubscriptions } from '../../../05-redis-and-service-sync/src/live.js';
import { startService } from '../createService.js';

// Console service: the staff dashboard, reports, announcements, the audit log
// and the live-update stream. Reports read replicas of every other service's data.
await startService('console-service', {
  routes: [
    ['/api/announcements', announcementsRouter],
    ['/api/live', liveRouter],
    ['/api/admin/live', adminLiveRouter],
    ['/api/admin', consoleAdminRouter],
  ],
  subscriptions: [registerAuditSubscriptions, registerLiveSubscriptions],
});
