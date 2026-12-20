import { Router } from 'express';
import { requireAuth, requireStaff } from '../shared/middleware/auth.js';
import { recordAudit } from '../staff-console/auditService.js';
import { writeAccess } from '../../../05-redis-and-service-sync/src/accessControl.js';
import { db } from '../../../06-er-diagram-and-database/src/db.js';
import { getUserDetail, listUsers, updateUser } from './adminUserService.js';

// Staff endpoints over accounts (list, block, change role). Mounted at /api/admin.

const router = Router();
router.use('/users', requireAuth, requireStaff);

// --- Users ------------------------------------------------------------------

router.get('/users', (req, res) => {
  res.json(listUsers(req.query));
});

router.get('/users/:id', (req, res) => {
  res.json(getUserDetail(req.params.id));
});

router.patch('/users/:id', async (req, res) => {
  const { user, changes, note } = updateUser(req.user, req.params.id, req.body ?? {});
  // Before answering: a block must reach every service before staff see "done".
  await writeAccess(db.data.users.filter((u) => u.id === user.id));
  for (const change of changes) {
    recordAudit(req.user, change.action, `user:${user.id}`, `${user.username}: ${change.from} → ${change.to}`, { ...change, note });
  }
  res.json({ user });
});

export default router;
