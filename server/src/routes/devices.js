import { Router } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { insert, one, q, update } from '../db/index.js';
import { requireRole } from '../auth.js';
import { notFound } from '../errors.js';
import { audit } from '../audit.js';
import { deviceStatus, disconnectDevice, hashToken } from '../device-hub.js';
import { reqStr } from './common.js';

const r = Router();
const newToken = () => crypto.randomBytes(24).toString('base64url');

r.get('/devices', requireRole('ADMIN'), async (req, res) => {
  const devices = await q('SELECT id, code, name, station, firmware, last_seen_at, created_at FROM devices ORDER BY station, name');
  res.json(devices.map((d) => ({ ...d, ...deviceStatus(d.id) })));
});

r.post('/devices', requireRole('ADMIN'), async (req, res) => {
  const d = z
    .object({
      code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{3,32}$/, 'Use 3-32 letters, numbers or dashes'),
      name: reqStr(2, 60),
      station: reqStr(2, 60),
    })
    .parse(req.body);
  const token = newToken();
  const device = await insert('devices', { ...d, tokenHash: hashToken(token) });
  await audit(req, 'create_device', 'device', device.id, { code: d.code });
  res.status(201).json({ device: { ...device, tokenHash: undefined }, token });
});

r.post('/devices/:id/token', requireRole('ADMIN'), async (req, res) => {
  const token = newToken();
  const device = await update('devices', req.params.id, { tokenHash: hashToken(token) });
  if (!device) throw notFound('Device');
  disconnectDevice(device.id);
  await audit(req, 'rotate_device_token', 'device', device.id);
  res.json({ device: { ...device, tokenHash: undefined }, token });
});

r.delete('/devices/:id', requireRole('ADMIN'), async (req, res) => {
  const device = await one('SELECT * FROM devices WHERE id = $1', [req.params.id]);
  if (!device) throw notFound('Device');
  disconnectDevice(device.id);
  await q('DELETE FROM devices WHERE id = $1', [device.id]);
  await audit(req, 'delete_device', 'device', device.id, { code: device.code });
  res.json({ ok: true });
});

export default r;
