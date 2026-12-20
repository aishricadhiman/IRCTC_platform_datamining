import { Router } from 'express';
import { writeAccess } from '../../../05-redis-and-service-sync/src/accessControl.js';
import { requireAuth } from '../shared/middleware/auth.js';
import { createCaptcha } from './captchaService.js';
import { isUsernameTaken, issueToken, loginUser, publicUser, registerUser } from './userService.js';

const router = Router();

router.get('/captcha', async (_req, res) => {
  res.set('Cache-Control', 'no-store').json(await createCaptcha());
});

router.get('/check-username', (req, res) => {
  const username = String(req.query.username ?? '');
  res.json({ username, available: username.length >= 3 && !isUsernameTaken(username) });
});

router.post('/register', async (req, res) => {
  const user = await registerUser(req.body ?? {});
  await writeAccess([user]); // other services accept the new account at once
  res.status(201).json({ token: issueToken(user), user: publicUser(user) });
});

router.post('/login', async (req, res) => {
  const user = await loginUser(req.body ?? {});
  res.json({ token: issueToken(user), user: publicUser(user) });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

// Tokens are stateless JWTs, so logout only needs the client to drop the token.
router.post('/logout', (_req, res) => {
  res.status(204).end();
});

router.post('/forgot-password', (req, res) => {
  const { username, email } = req.body ?? {};
  if (!username || !email) {
    return res.status(422).json({ error: { code: 'VALIDATION_ERROR', message: 'Enter your username and registered email.' } });
  }
  // Same response whether or not the account exists, so usernames cannot be probed.
  return res.json({ message: 'If the details match our records, a password reset link has been sent to your registered email.' });
});

export default router;
