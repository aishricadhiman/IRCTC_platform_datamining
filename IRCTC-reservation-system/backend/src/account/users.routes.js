import { Router } from 'express';
import { requireAuth } from '../shared/middleware/auth.js';
import {
  changePassword,
  deleteMasterPassenger,
  listMasterPassengers,
  publicUser,
  saveMasterPassenger,
  updateProfile,
} from './userService.js';

export const usersRouter = Router();
usersRouter.use(requireAuth);

usersRouter.get('/me', (req, res) => {
  res.json({ user: publicUser(req.user) });
});

usersRouter.patch('/me', (req, res) => {
  res.json({ user: publicUser(updateProfile(req.user, req.body ?? {})) });
});

usersRouter.post('/me/password', (req, res) => {
  changePassword(req.user, req.body ?? {});
  res.json({ message: 'Password changed successfully.' });
});

usersRouter.get('/me/master-passengers', (req, res) => {
  res.json({ passengers: listMasterPassengers(req.user) });
});

usersRouter.post('/me/master-passengers', (req, res) => {
  res.status(201).json({ passenger: saveMasterPassenger(req.user, req.body ?? {}) });
});

usersRouter.put('/me/master-passengers/:id', (req, res) => {
  res.json({ passenger: saveMasterPassenger(req.user, req.body ?? {}, req.params.id) });
});

usersRouter.delete('/me/master-passengers/:id', (req, res) => {
  deleteMasterPassenger(req.user, req.params.id);
  res.status(204).end();
});
