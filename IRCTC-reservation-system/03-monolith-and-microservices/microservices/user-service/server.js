import './env.js';
import adminUsersRouter from '../../../backend/src/account/adminUsers.routes.js';
import authRouter from '../../../backend/src/account/auth.routes.js';
import { usersRouter } from '../../../backend/src/account/users.routes.js';
import { applyUserDefaults } from '../../../backend/src/account/userService.js';
import { writeAccess } from '../../../05-redis-and-service-sync/src/accessControl.js';
import { db } from '../../../06-er-diagram-and-database/src/db.js';
import { startService } from '../createService.js';

// User service: accounts, login, captcha, profiles, saved passengers.
await startService('user-service', {
  routes: [
    ['/api/auth', authRouter],
    ['/api/users', usersRouter],
    ['/api/admin', adminUsersRouter],
  ],
  onStart: async () => {
    applyUserDefaults();
    await writeAccess(db.data.users); // the shared access list starts complete
  },
});
