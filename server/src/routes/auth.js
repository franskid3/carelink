import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { insert, one } from '../db/index.js';
import { authenticate, clearSession, issueSession, publicUser } from '../auth.js';
import { HttpError } from '../errors.js';
import { audit } from '../audit.js';
import { notifyRole } from '../notify.js';
import { dateStr, reqStr } from './common.js';

const r = Router();
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please wait a few minutes and try again.' },
});

r.post('/login', limiter, async (req, res) => {
  const { identifier, password } = z.object({ identifier: reqStr(), password: z.string().min(1) }).parse(req.body);
  let user = null;
  if (identifier.includes('@')) {
    user = await one('SELECT * FROM users WHERE email = $1', [identifier.toLowerCase()]);
  } else {
    user = await one(
      `SELECT u.* FROM users u JOIN patients p ON p.id = u.patient_id WHERE p.hospital_number = $1`,
      [identifier.toUpperCase()],
    );
  }
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) throw new HttpError(401, 'Incorrect login details');
  if (user.status === 'PENDING') throw new HttpError(403, 'Your account is waiting for admin approval');
  if (user.status === 'DISABLED') throw new HttpError(403, 'Your account has been disabled. Contact the administrator.');
  await one('UPDATE users SET last_login_at = now() WHERE id = $1 RETURNING id', [user.id]);
  issueSession(res, user);
  req.user = user;
  await audit(req, 'login', 'user', user.id);
  res.json({ user: publicUser(user) });
});

r.post('/logout', (req, res) => {
  clearSession(res);
  res.json({ ok: true });
});

r.get('/me', authenticate, (req, res) => res.json({ user: publicUser(req.user) }));

r.post('/register', limiter, async (req, res) => {
  const d = z
    .object({
      fullName: reqStr(3, 120),
      email: z.string().trim().email(),
      phone: reqStr(7, 20),
      role: z.enum(['DOCTOR', 'NURSE']),
      licenseNumber: reqStr(3, 40),
      password: z.string().min(8, 'Password must be at least 8 characters'),
    })
    .parse(req.body);
  const user = await insert('users', {
    fullName: d.fullName,
    email: d.email.toLowerCase(),
    phone: d.phone,
    role: d.role,
    licenseNumber: d.licenseNumber,
    passwordHash: await bcrypt.hash(d.password, 10),
    status: 'PENDING',
  });
  req.user = user;
  await audit(req, 'register_staff', 'user', user.id, { role: d.role });
  await notifyRole('ADMIN', {
    title: 'New staff registration',
    body: `${d.fullName} registered as a ${d.role.toLowerCase()} and needs approval.`,
    link: '/admin/users',
  });
  res.status(201).json({ ok: true });
});

r.post('/activate', limiter, async (req, res) => {
  const d = z
    .object({
      hospitalNumber: reqStr(),
      dateOfBirth: dateStr,
      phone: reqStr(7, 20),
      password: z.string().min(8, 'Password must be at least 8 characters'),
    })
    .parse(req.body);
  const p = await one('SELECT * FROM patients WHERE hospital_number = $1', [d.hospitalNumber.toUpperCase()]);
  const digits = (s) => String(s).replace(/\D/g, '').slice(-10);
  if (!p || p.dateOfBirth !== d.dateOfBirth || digits(p.phone) !== digits(d.phone)) {
    throw new HttpError(400, 'Those details do not match our records. Check them or ask at the records desk.');
  }
  if (await one('SELECT id FROM users WHERE patient_id = $1', [p.id])) {
    throw new HttpError(409, 'This hospital number already has an account. Log in instead.');
  }
  const user = await insert('users', {
    fullName: `${p.firstName} ${p.lastName}`,
    role: 'PATIENT',
    status: 'ACTIVE',
    phone: p.phone,
    patientId: p.id,
    passwordHash: await bcrypt.hash(d.password, 10),
  });
  issueSession(res, user);
  req.user = user;
  await audit(req, 'activate_patient_account', 'patient', p.id);
  res.status(201).json({ user: publicUser(user) });
});

export default r;
