import { redis, rkey, useRedis } from './redis.js';

// Account status and role, shared through Redis with no replication delay.
//
// Most data may be a few milliseconds stale in a replica, but not this: when
// staff block an account, the very next request to *any* service must be
// refused. So the user service writes status and role straight into one Redis
// hash (irctc:user-access) before it answers, and every service's auth
// middleware reads that hash on each request.
//
// In the monolith there is one copy of the users, so this is a no-op.

const KEY = () => rkey('user-access');

export async function writeAccess(users) {
  if (!useRedis() || users.length === 0) return;
  const entries = Object.fromEntries(users.map((u) => [u.id, JSON.stringify({ username: u.username, status: u.status, role: u.role })]));
  await (await redis()).hSet(KEY(), entries);
}

export async function readAccess(userId) {
  if (!useRedis()) return null;
  const value = await (await redis()).hGet(KEY(), userId);
  return value ? JSON.parse(value) : null;
}
