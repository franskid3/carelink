import webpush from 'web-push';
import { q } from './db/index.js';
import { config } from './config.js';

export const pushEnabled = Boolean(config.vapidPublic && config.vapidPrivate);
if (pushEnabled) webpush.setVapidDetails(config.vapidSubject, config.vapidPublic, config.vapidPrivate);

export async function sendPush(userId, payload) {
  if (!pushEnabled) return;
  const subs = await q('SELECT * FROM push_subscriptions WHERE user_id = $1', [userId]);
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify(payload),
          { TTL: 3600, urgency: 'high' },
        );
      } catch (err) {
        if (err.statusCode === 404 || err.statusCode === 410) {
          await q('DELETE FROM push_subscriptions WHERE id = $1', [s.id]);
        } else {
          console.warn('push failed', err.statusCode || err.message);
        }
      }
    }),
  );
}
