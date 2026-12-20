import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { config } from '../config.js';
import { db } from '../../../06-er-diagram-and-database/src/db.js';
import { HttpError, conflict, notFound, unauthorized, unprocessable } from '../shared/lib/errors.js';
import { diffDays, isValidDateString, todayIst } from '../shared/lib/dates.js';
import { parse } from '../shared/lib/validate.js';
import { verifyCaptcha } from './captchaService.js';

const nameRule = z
  .string()
  .trim()
  .min(3, 'Name must be at least 3 characters')
  .max(50, 'Name can be at most 50 characters')
  .regex(/^[A-Za-z .]+$/, 'Name can contain only letters, spaces and dots');

export const passwordRule = z
  .string()
  .min(8, 'Password must be 8 to 15 characters long')
  .max(15, 'Password must be 8 to 15 characters long')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
  .regex(/\d/, 'Password must contain at least one digit');

const mobileRule = z.string().trim().regex(/^[6-9]\d{9}$/, 'Enter a valid 10 digit mobile number');
const emailRule = z.string().trim().toLowerCase().email('Enter a valid email address');

const addressSchema = z.object({
  line1: z.string().trim().min(3, 'Enter your address').max(100),
  city: z.string().trim().min(2, 'Enter city').max(50),
  state: z.string().trim().min(2, 'Select state').max(50),
  pincode: z.string().trim().regex(/^[1-9]\d{5}$/, 'Enter a valid 6 digit PIN code'),
});

const profileFields = {
  fullName: nameRule,
  email: emailRule,
  mobile: mobileRule,
  gender: z.enum(['M', 'F', 'T'], 'Select gender'),
  dob: z
    .string()
    .refine(isValidDateString, 'Enter a valid date of birth')
    .refine((d) => diffDays(todayIst(), d) >= 18 * 365.25, 'You must be at least 18 years old'),
  occupation: z.string().trim().max(40).optional().default(''),
  nationality: z.string().trim().max(40).optional().default('India'),
  address: addressSchema,
};

const registerSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Username must be 3 to 35 characters long')
    .max(35, 'Username must be 3 to 35 characters long')
    .regex(/^[A-Za-z0-9_]+$/, 'Username can contain only letters, digits and underscore'),
  password: passwordRule,
  ...profileFields,
});

const loginSchema = z.object({
  username: z.string().trim().min(1, 'Enter username'),
  password: z.string().min(1, 'Enter password'),
  captchaId: z.string().optional(),
  captchaText: z.string().optional(),
});

const updateProfileSchema = z.object(profileFields).partial();

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password'),
  newPassword: passwordRule,
});

const masterPassengerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(3, 'Name must be at least 3 characters')
    .max(16, 'Name can be at most 16 characters')
    .regex(/^[A-Za-z .]+$/, 'Name can contain only letters, spaces and dots'),
  age: z.coerce.number().int().min(5, 'Age must be at least 5').max(125, 'Enter a valid age'),
  gender: z.enum(['M', 'F', 'T'], 'Select gender'),
  berthPreference: z.string().trim().optional().default(''),
  foodChoice: z.string().trim().optional().default(''),
  nationality: z.string().trim().optional().default('India'),
});

export function publicUser(user) {
  const { passwordHash, ...rest } = user;
  return rest;
}

export function issueToken(user) {
  return jwt.sign({ sub: user.id, username: user.username }, config.jwtSecret, { expiresIn: config.tokenTtl });
}

// The verified claims of a token ({ sub, username }), or null.
export function tokenClaims(token) {
  try {
    return jwt.verify(token, config.jwtSecret);
  } catch {
    return null;
  }
}


function findByUsername(username) {
  const needle = username.toLowerCase();
  return db.data.users.find((u) => u.username.toLowerCase() === needle);
}

export const isUsernameTaken = (username) => Boolean(findByUsername(String(username ?? '').trim()));

export const ROLES = ['passenger', 'staff', 'admin'];
export const USER_STATUSES = ['ACTIVE', 'BLOCKED'];

// Older data files predate roles; give every account the passenger defaults.
export function applyUserDefaults() {
  for (const user of db.data.users) {
    user.role ??= 'passenger';
    user.status ??= 'ACTIVE';
  }
}

export async function registerUser(input) {
  const data = parse(registerSchema, input);
  await verifyCaptcha(input.captchaId, input.captchaText);
  return createAccount(data);
}

// Synchronous, captcha-free account creation for the demo seed.
export function createUserAccount(input, options = {}) {
  return createAccount(parse(registerSchema, input), options);
}

function createAccount(data, { role = 'passenger', passwordHash = null } = {}) {
  if (isUsernameTaken(data.username)) throw conflict('This username is already taken. Please choose another one.', [{ field: 'username', message: 'Username already exists' }]);
  if (db.data.users.some((u) => u.email === data.email)) throw conflict('An account with this email already exists.', [{ field: 'email', message: 'Email already registered' }]);
  if (db.data.users.some((u) => u.mobile === data.mobile)) throw conflict('An account with this mobile number already exists.', [{ field: 'mobile', message: 'Mobile already registered' }]);

  const { password, ...profile } = data;
  const user = {
    id: crypto.randomUUID(),
    ...profile,
    role,
    status: 'ACTIVE',
    // Seeding reuses one pre-computed hash for every demo account; bcrypt is slow on purpose.
    passwordHash: passwordHash ?? bcrypt.hashSync(password, 10),
    createdAt: new Date().toISOString(),
    lastLoginAt: null,
  };
  db.data.users.push(user);
  db.save();
  return user;
}

export async function loginUser(input) {
  const data = parse(loginSchema, input);
  await verifyCaptcha(data.captchaId, data.captchaText);
  const user = findByUsername(data.username);
  if (!user || !bcrypt.compareSync(data.password, user.passwordHash)) {
    throw unauthorized('Invalid username or password.');
  }
  if (user.status === 'BLOCKED') {
    throw new HttpError(403, 'ACCOUNT_BLOCKED', 'This account has been blocked. Please contact IRCTC customer care.');
  }
  user.lastLoginAt = new Date().toISOString();
  db.save();
  return user;
}

export function updateProfile(user, input) {
  const data = parse(updateProfileSchema, input);
  if (data.email && db.data.users.some((u) => u.id !== user.id && u.email === data.email)) {
    throw conflict('This email is used by another account.', [{ field: 'email', message: 'Email already registered' }]);
  }
  if (data.mobile && db.data.users.some((u) => u.id !== user.id && u.mobile === data.mobile)) {
    throw conflict('This mobile number is used by another account.', [{ field: 'mobile', message: 'Mobile already registered' }]);
  }
  Object.assign(user, data, { updatedAt: new Date().toISOString() });
  db.save();
  return user;
}

export function changePassword(user, input) {
  const data = parse(changePasswordSchema, input);
  if (!bcrypt.compareSync(data.currentPassword, user.passwordHash)) {
    throw unprocessable('INVALID_PASSWORD', 'Current password is incorrect.', [{ field: 'currentPassword', message: 'Current password is incorrect' }]);
  }
  user.passwordHash = bcrypt.hashSync(data.newPassword, 10);
  db.save();
}

const publicPassenger = ({ userId, ...passenger }) => passenger;

export function listMasterPassengers(user) {
  return db.data.masterPassengers.filter((p) => p.userId === user.id).map(publicPassenger);
}

export function saveMasterPassenger(user, input, id) {
  const data = parse(masterPassengerSchema, input);
  if (id) {
    const existing = db.data.masterPassengers.find((p) => p.id === id && p.userId === user.id);
    if (!existing) throw notFound('Passenger not found in your master list');
    Object.assign(existing, data, { name: data.name.toUpperCase() });
    db.save();
    return publicPassenger(existing);
  }
  if (listMasterPassengers(user).length >= 20) {
    throw unprocessable('LIMIT_REACHED', 'You can save up to 20 passengers in your master list.');
  }
  const passenger = { id: crypto.randomUUID(), userId: user.id, ...data, name: data.name.toUpperCase(), createdAt: new Date().toISOString() };
  db.data.masterPassengers.push(passenger);
  db.save();
  return publicPassenger(passenger);
}

export function deleteMasterPassenger(user, id) {
  const index = db.data.masterPassengers.findIndex((p) => p.id === id && p.userId === user.id);
  if (index < 0) throw notFound('Passenger not found in your master list');
  db.data.masterPassengers.splice(index, 1);
  db.save();
}

export const hashPassword = (password) => bcrypt.hashSync(password, 10);
