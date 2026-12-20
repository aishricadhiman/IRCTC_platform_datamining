import { config } from '../../config.js';
import { HttpError } from '../lib/errors.js';
import { readAccess } from '../../../../05-redis-and-service-sync/src/accessControl.js';
import { db } from '../../../../06-er-diagram-and-database/src/db.js';
import { tokenClaims } from '../../account/userService.js';

// The user comes from this service's users (its own, or its replica). In the
// microservices, status and role are then taken from the shared access list,
// which is never behind (see 05-redis-and-service-sync/src/accessControl.js);
// it also covers an account created a moment ago whose replica has not arrived.
export async function requireAuth(req, _res, next) {
  const header = req.headers.authorization ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
  if (!token) throw new HttpError(401, 'UNAUTHORIZED', 'Please login to continue.');
  const claims = tokenClaims(token);
  if (!claims) throw new HttpError(401, 'SESSION_EXPIRED', 'Your session has expired. Please login again.');

  let user = db.data.users.find((u) => u.id === claims.sub) ?? null;
  const access = await readAccess(claims.sub);
  if (access) user = { ...(user ?? { id: claims.sub, username: access.username }), status: access.status, role: access.role };
  if (!user) throw new HttpError(401, 'SESSION_EXPIRED', 'Your session has expired. Please login again.');
  if (user.status === 'BLOCKED') {
    throw new HttpError(403, 'ACCOUNT_BLOCKED', 'This account has been blocked. Please contact IRCTC customer care.');
  }
  req.user = user;
  next();
}

// Staff read and act on other people's bookings; admins also change trains and settings.
const requireRole = (roles, message) => (req, _res, next) => {
  if (!roles.includes(req.user?.role)) throw new HttpError(403, 'FORBIDDEN', message);
  next();
};

export const requireStaff = requireRole(['staff', 'admin'], 'This area is restricted to railway staff.');
export const requireAdmin = requireRole(['admin'], 'This action requires an administrator account.');

// Service-to-service calls carry a shared secret instead of a user token.
export function requireInternal(req, _res, next) {
  if (req.get('X-Internal-Token') !== config.internalToken) throw new HttpError(403, 'FORBIDDEN', 'Internal endpoint.');
  next();
}
