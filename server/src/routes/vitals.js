import { Router } from 'express';
import { z } from 'zod';
import { insert, one, q, withTx } from '../db/index.js';
import { requireRole, STAFF } from '../auth.js';
import { HttpError, notFound } from '../errors.js';
import { audit } from '../audit.js';
import { emitTo } from '../realtime.js';
import { abortDeviceSession, deviceStatus, getSession, startDeviceSession } from '../device-hub.js';
import { MANUAL_CODES, cleanValues, computeBmi, evaluateVitals, recordObservations } from '../vitals-rules.js';
import { emitQueue } from './encounters.js';

const r = Router();

r.get('/devices/status', requireRole(...STAFF), async (req, res) => {
  const devices = await q('SELECT id, code, name, station, firmware, last_seen_at FROM devices ORDER BY station, name');
  res.json(devices.map((d) => ({ ...d, ...deviceStatus(d.id) })));
});

r.post('/vitals/sessions', requireRole('NURSE', 'DOCTOR'), async (req, res) => {
  const d = z.object({ deviceId: z.string().uuid(), encounterId: z.string().uuid() }).parse(req.body);
  const enc = await one(
    `SELECT e.*, p.first_name, p.last_name, p.hospital_number FROM encounters e JOIN patients p ON p.id = e.patient_id WHERE e.id = $1`,
    [d.encounterId],
  );
  if (!enc) throw notFound('Visit');
  if (!['CHECKED_IN', 'WAITING', 'IN_CONSULTATION'].includes(enc.status)) throw new HttpError(409, 'This visit is closed');
  const device = await one('SELECT * FROM devices WHERE id = $1', [d.deviceId]);
  if (!device) throw notFound('Device');
  const session = await insert('vitals_sessions', {
    deviceId: device.id,
    encounterId: enc.id,
    patientId: enc.patientId,
    nurseId: req.user.id,
    status: 'RUNNING',
    phase: 'starting',
  });
  try {
    startDeviceSession(device.id, session, enc);
  } catch (err) {
    await q(`UPDATE vitals_sessions SET status = 'ERROR', error = $2 WHERE id = $1`, [session.id, err.message]);
    throw err;
  }
  await audit(req, 'vitals_start', 'vitals_session', session.id, { device: device.code, encounterId: enc.id });
  res.status(201).json(await getSession(session.id));
});

r.get('/vitals/sessions/:id', requireRole(...STAFF), async (req, res) => {
  const s = await getSession(req.params.id);
  if (!s) throw notFound('Measurement');
  res.json(s);
});

r.post('/vitals/sessions/:id/abort', requireRole('NURSE', 'DOCTOR'), async (req, res) => {
  const s = await getSession(req.params.id);
  if (!s) throw notFound('Measurement');
  if (s.status === 'RUNNING') {
    await abortDeviceSession(s.deviceId, s.id);
    await audit(req, 'vitals_abort', 'vitals_session', s.id);
  }
  res.json(await getSession(s.id));
});

r.post('/vitals/sessions/:id/discard', requireRole('NURSE', 'DOCTOR'), async (req, res) => {
  const s = await getSession(req.params.id);
  if (!s) throw notFound('Measurement');
  if (['DRAFT_READY', 'ERROR', 'ABORTED'].includes(s.status)) {
    await q(`UPDATE vitals_sessions SET status = 'DISCARDED', updated_at = now() WHERE id = $1`, [s.id]);
    await audit(req, 'vitals_discard', 'vitals_session', s.id);
  }
  res.json(await getSession(s.id));
});

r.post('/vitals/sessions/:id/save', requireRole('NURSE', 'DOCTOR'), async (req, res) => {
  const s = await getSession(req.params.id);
  if (!s) throw notFound('Measurement');
  if (s.status !== 'DRAFT_READY') throw new HttpError(409, 'This measurement is not ready to save');
  if (s.draft?.errors?.length) throw new HttpError(400, 'This reading has errors and cannot be saved. Retake the measurement.');
  const manual = cleanValues(req.body?.manual, MANUAL_CODES);
  const bmi = computeBmi(manual.height, manual.weight);
  if (bmi) manual.bmi = bmi;
  const manualReview = evaluateVitals(manual);
  if (manualReview.errors.length) throw new HttpError(400, manualReview.errors.join(' '));

  await withTx(async (c) => {
    await recordObservations(c, {
      patientId: s.patientId,
      encounterId: s.encounterId,
      values: s.draft.values,
      method: 'DEVICE',
      deviceId: s.deviceId,
      sessionId: s.id,
      takenById: req.user.id,
    });
    await recordObservations(c, { patientId: s.patientId, encounterId: s.encounterId, values: manual, method: 'MANUAL', takenById: req.user.id });
    await c.query(`UPDATE vitals_sessions SET status = 'SAVED', updated_at = now() WHERE id = $1`, [s.id]);
  });
  await audit(req, 'vitals_save', 'vitals_session', s.id, { values: s.draft.values, manual });
  const saved = await getSession(s.id);
  emitTo(`session:${s.id}`, 'vitals:session', saved);
  emitQueue();
  res.json(saved);
});

export default r;
