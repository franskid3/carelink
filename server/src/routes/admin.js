import { Router } from 'express';
import { one, q } from '../db/index.js';
import { requireRole } from '../auth.js';
import { deviceStatus } from '../device-hub.js';
import { startOfToday } from './common.js';

const r = Router();

r.get('/admin/stats', requireRole('ADMIN'), async (req, res) => {
  const today = startOfToday();
  const s = await one(
    `SELECT
       (SELECT COUNT(*) FROM patients)::int AS patients,
       (SELECT COUNT(*) FROM users WHERE role <> 'PATIENT' AND status = 'ACTIVE')::int AS staff,
       (SELECT COUNT(*) FROM users WHERE status = 'PENDING')::int AS pending_staff,
       (SELECT COUNT(*) FROM encounters WHERE checked_in_at >= $1)::int AS visits_today,
       (SELECT COUNT(*) FROM encounters WHERE checked_in_at >= $1 AND status = 'WAITING')::int AS waiting,
       (SELECT COUNT(DISTINCT session_id) FROM observations WHERE taken_at >= $1 AND session_id IS NOT NULL)::int AS device_readings_today,
       (SELECT COUNT(*) FROM lab_results WHERE status = 'ORDERED')::int AS pending_labs`,
    [today],
  );
  const devices = await q('SELECT id FROM devices');
  s.devicesOnline = devices.filter((d) => deviceStatus(d.id).online).length;
  s.devices = devices.length;
  res.json(s);
});

r.get('/admin/audit', requireRole('ADMIN'), async (req, res) => {
  res.json(
    await q(
      `SELECT a.*, u.full_name AS user_name, u.role AS user_role
       FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.created_at DESC LIMIT 300`,
    ),
  );
});

export default r;
