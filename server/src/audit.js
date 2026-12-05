import { insert } from './db/index.js';

/** Record who did what. Never throws: auditing must not break a request. */
export async function audit(req, action, entity = null, entityId = null, details = null) {
  try {
    await insert('audit_logs', {
      userId: req.user?.id ?? null,
      action,
      entity,
      entityId: entityId ? String(entityId) : null,
      details,
      ip: req.ip ?? null,
    });
  } catch (err) {
    console.error('audit failed', err.message);
  }
}
