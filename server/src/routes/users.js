import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { insert, one, q, update } from '../db/index.js';
import { publicUser, requireRole, STAFF } from '../auth.js';
import { HttpError, notFound } from '../errors.js';
import { audit } from '../audit.js';
import { notify } from '../notify.js';
import { optStr, reqStr } from './common.js';

const r = Router();

r.get('/users', requireRole('ADMIN'), async (req, res) => {
  const params = [];
  let where = `role <> 'PATIENT'`;
  if (req.query.status) {
    params.push(String(req.query.status));
    where += ` AND status = $${params.length}`;
  }
  const users = await q(`SELECT * FROM users WHERE ${where} ORDER BY status = 'PENDING' DESC, created_at DESC`, params);
  res.json(users.map(publicUser));
});

r.post('/users', requireRole('ADMIN'), async (req, res) => {
  const d = z
    .object({
      fullName: reqStr(3, 120),
      email: z.string().trim().email(),
      phone: optStr(20),
      role: z.enum(['ADMIN', 'DOCTOR', 'NURSE']),
      licenseNumber: optStr(40),
      room: optStr(60),
      password: z.string().min(8),
    })
    .parse(req.body);
  const user = await insert('users', {
    fullName: d.fullName,
    email: d.email.toLowerCase(),
    phone: d.phone ?? null,
    role: d.role,
    licenseNumber: d.licenseNumber ?? null,
    room: d.room ?? null,
    status: 'ACTIVE',
    passwordHash: await bcrypt.hash(d.password, 10),
  });
  await audit(req, 'create_staff', 'user', user.id, { role: d.role });
  res.status(201).json(publicUser(user));
});

r.patch('/users/:id', requireRole('ADMIN'), async (req, res) => {
  const d = z
    .object({
      status: z.enum(['PENDING', 'ACTIVE', 'DISABLED']).optional(),
      role: z.enum(['ADMIN', 'DOCTOR', 'NURSE']).optional(),
      room: optStr(60),
    })
    .parse(req.body);
  const target = await one('SELECT * FROM users WHERE id = $1', [req.params.id]);
  if (!target || target.role === 'PATIENT') throw notFound('Staff member');
  if (target.id === req.user.id && ((d.status && d.status !== 'ACTIVE') || (d.role && d.role !== 'ADMIN'))) {
    throw new HttpError(400, 'You cannot remove your own admin access');
  }
  const updated = await update('users', target.id, { status: d.status, role: d.role, room: d.room });
  await audit(req, 'update_staff', 'user', target.id, d);
  if (d.status === 'ACTIVE' && target.status === 'PENDING') {
    await notify([target.id], { title: 'Account approved', body: 'Your CareLink account has been approved.', link: '/' });
  }
  res.json(publicUser(updated));
});

r.get('/staff/doctors', requireRole(...STAFF), async (req, res) => {
  res.json(await q(`SELECT id, full_name, room FROM users WHERE role = 'DOCTOR' AND status = 'ACTIVE' ORDER BY full_name`));
});

export default r;
