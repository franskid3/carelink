import { insert, one, q } from './db/index.js';
import { emitTo } from './realtime.js';
import { sendPush } from './push.js';

/** In-app notification + live socket event + phone push (if subscribed). */
export async function notify(userIds, { title, body, link = '/' }) {
  for (const userId of new Set(userIds.filter(Boolean))) {
    const n = await insert('notifications', { userId, title, body, link });
    emitTo(`user:${userId}`, 'notification', n);
    sendPush(userId, { title, body, link }).catch(() => {});
  }
}

export async function notifyRole(role, message) {
  const users = await q(`SELECT id FROM users WHERE role = $1 AND status = 'ACTIVE'`, [role]);
  await notify(users.map((u) => u.id), message);
}

export async function patientUserId(patientId) {
  const u = await one(`SELECT id FROM users WHERE patient_id = $1 AND status = 'ACTIVE'`, [patientId]);
  return u?.id ?? null;
}
