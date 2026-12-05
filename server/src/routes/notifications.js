import { Router } from 'express';
import { z } from 'zod';
import { one, q } from '../db/index.js';
import { config } from '../config.js';
import { pushEnabled } from '../push.js';

const r = Router();

r.get('/notifications', async (req, res) => {
  const items = await q(`SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30`, [req.user.id]);
  const { n } = await one(`SELECT COUNT(*)::int AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL`, [req.user.id]);
  res.json({ items, unread: n });
});

r.post('/notifications/read-all', async (req, res) => {
  await q(`UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL`, [req.user.id]);
  res.json({ ok: true });
});

r.post('/notifications/:id/read', async (req, res) => {
  await q(`UPDATE notifications SET read_at = now() WHERE id = $1 AND user_id = $2`, [req.params.id, req.user.id]);
  res.json({ ok: true });
});

r.get('/push/key', (req, res) => res.json({ enabled: pushEnabled, publicKey: pushEnabled ? config.vapidPublic : null }));

r.post('/push/subscribe', async (req, res) => {
  const d = z
    .object({ endpoint: z.string().url(), keys: z.object({ p256dh: z.string().min(10), auth: z.string().min(5) }) })
    .parse(req.body);
  await q(
    `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ($1,$2,$3,$4)
     ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth`,
    [req.user.id, d.endpoint, d.keys.p256dh, d.keys.auth],
  );
  res.status(201).json({ ok: true });
});

r.post('/push/unsubscribe', async (req, res) => {
  await q(`DELETE FROM push_subscriptions WHERE endpoint = $1 AND user_id = $2`, [String(req.body?.endpoint || ''), req.user.id]);
  res.json({ ok: true });
});

export default r;
