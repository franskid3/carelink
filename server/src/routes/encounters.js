import { Router } from 'express';
import { z } from 'zod';
import { insert, one, q, update, withTx } from '../db/index.js';
import { requireRole, STAFF } from '../auth.js';
import { HttpError, notFound } from '../errors.js';
import { audit } from '../audit.js';
import { emitTo, STAFF_ROOMS } from '../realtime.js';
import { notify, notifyRole, patientUserId } from '../notify.js';
import { cleanValues, computeBmi, evaluateVitals, latestByCode, recordObservations } from '../vitals-rules.js';
import { optStr, startOfToday } from './common.js';

const r = Router();
const OPEN = ['CHECKED_IN', 'WAITING', 'IN_CONSULTATION'];

export const emitQueue = () => emitTo(STAFF_ROOMS, 'queue:update', { at: Date.now() });

async function getEncounter(id) {
  const e = await one(
    `SELECT e.*, p.first_name, p.last_name, p.hospital_number, p.sex, p.date_of_birth, p.allergies,
            d.full_name AS doctor_name, d.room AS doctor_room, n.full_name AS checked_in_by_name
     FROM encounters e JOIN patients p ON p.id = e.patient_id
     LEFT JOIN users d ON d.id = e.doctor_id JOIN users n ON n.id = e.checked_in_by_id
     WHERE e.id = $1`,
    [id],
  );
  if (!e) throw notFound('Visit');
  return e;
}

const patientName = (e) => `${e.firstName} ${e.lastName}`;

r.post('/encounters', requireRole(...STAFF), async (req, res) => {
  const d = z.object({ patientId: z.string().uuid(), reason: optStr(200) }).parse(req.body);
  const existing = await one(
    `SELECT * FROM encounters WHERE patient_id = $1 AND status = ANY($2) AND checked_in_at >= $3
     ORDER BY checked_in_at DESC LIMIT 1`,
    [d.patientId, OPEN, startOfToday()],
  );
  if (existing) return res.json(existing);
  const e = await insert('encounters', { patientId: d.patientId, reason: d.reason ?? null, checkedInById: req.user.id });
  await audit(req, 'check_in', 'encounter', e.id, { patientId: d.patientId });
  emitQueue();
  res.status(201).json(e);
});

r.get('/encounters/queue', requireRole(...STAFF), async (req, res) => {
  const list = await q(
    `SELECT e.*, p.first_name, p.last_name, p.hospital_number, p.sex, p.date_of_birth, p.allergies,
            d.full_name AS doctor_name, d.room AS doctor_room, n.full_name AS checked_in_by_name
     FROM encounters e JOIN patients p ON p.id = e.patient_id
     LEFT JOIN users d ON d.id = e.doctor_id JOIN users n ON n.id = e.checked_in_by_id
     WHERE e.status = ANY($1) AND e.checked_in_at >= $2
     ORDER BY e.queue_number NULLS LAST, e.checked_in_at`,
    [OPEN, startOfToday()],
  );
  const ids = list.map((e) => e.id);
  const obs = ids.length ? await q('SELECT * FROM observations WHERE encounter_id = ANY($1)', [ids]) : [];
  for (const e of list) {
    const mine = obs.filter((o) => o.encounterId === e.id);
    const latest = latestByCode(mine);
    e.vitals = Object.fromEntries(Object.entries(latest).map(([k, o]) => [k, o.value]));
  }
  res.json(list);
});

r.get('/encounters/:id', requireRole(...STAFF), async (req, res) => {
  const e = await getEncounter(req.params.id);
  e.observations = await q(
    `SELECT o.*, u.full_name AS taken_by_name FROM observations o JOIN users u ON u.id = o.taken_by_id
     WHERE o.encounter_id = $1 ORDER BY o.taken_at`,
    [e.id],
  );
  e.prescriptions = await q(`SELECT * FROM prescriptions WHERE encounter_id = $1 ORDER BY created_at`, [e.id]);
  if (req.user.role !== 'NURSE') {
    e.labs = await q(`SELECT * FROM lab_results WHERE encounter_id = $1 ORDER BY ordered_at`, [e.id]);
  }
  if (req.user.role === 'DOCTOR') {
    e.notes = await q(
      `SELECT c.*, u.full_name AS author_name FROM clinical_notes c JOIN users u ON u.id = c.author_id
       WHERE c.encounter_id = $1 ORDER BY c.created_at`,
      [e.id],
    );
  }
  await audit(req, 'view_encounter', 'encounter', e.id);
  res.json(e);
});

r.post('/encounters/:id/waiting', requireRole('NURSE', 'DOCTOR', 'ADMIN'), async (req, res) => {
  const e = await getEncounter(req.params.id);
  if (e.status !== 'CHECKED_IN' && e.status !== 'WAITING') throw new HttpError(409, 'This patient is no longer at triage');
  let queueNumber = e.queueNumber;
  if (!queueNumber) {
    const agg = await one(`SELECT COALESCE(MAX(queue_number), 0) + 1 AS next FROM encounters WHERE checked_in_at >= $1`, [
      startOfToday(),
    ]);
    queueNumber = agg.next;
  }
  const updated = await update('encounters', e.id, { status: 'WAITING', queueNumber, sentToWaitingAt: new Date() });
  await audit(req, 'send_to_waiting_room', 'encounter', e.id, { queueNumber });
  emitQueue();
  await notify([await patientUserId(e.patientId)], {
    title: 'You are in the waiting room',
    body: `Your queue number is ${queueNumber}. We will notify you when the doctor is ready.`,
    link: '/',
  });
  await notifyRole('DOCTOR', {
    title: `Queue #${queueNumber} is waiting`,
    body: `${patientName(e)} is ready for consultation.`,
    link: '/queue',
  });
  res.json(updated);
});

r.post('/encounters/:id/call', requireRole('DOCTOR'), async (req, res) => {
  const e = await getEncounter(req.params.id);
  if (e.status !== 'WAITING') throw new HttpError(409, 'This patient is not in the waiting room');
  const updated = await update('encounters', e.id, { status: 'IN_CONSULTATION', doctorId: req.user.id, calledAt: new Date() });
  const room = req.user.room || 'the consulting room';
  await audit(req, 'call_patient', 'encounter', e.id);
  emitQueue();
  const event = {
    encounterId: e.id,
    queueNumber: e.queueNumber,
    patientName: patientName(e),
    doctorName: req.user.fullName,
    room,
  };
  emitTo(STAFF_ROOMS, 'queue:callin', event);
  emitTo(`patient:${e.patientId}`, 'queue:callin', event);
  await notify([await patientUserId(e.patientId)], {
    title: 'The doctor is ready to see you',
    body: `${req.user.fullName} is ready for you. Please go to ${room}.`,
    link: '/',
  });
  await notifyRole('NURSE', {
    title: `Queue #${e.queueNumber}: please send in`,
    body: `${req.user.fullName} has called ${patientName(e)} to ${room}.`,
    link: '/queue',
  });
  res.json(updated);
});

r.post('/encounters/:id/complete', requireRole('DOCTOR'), async (req, res) => {
  const e = await getEncounter(req.params.id);
  if (e.status === 'COMPLETED') return res.json(e);
  const updated = await update('encounters', e.id, { status: 'COMPLETED', completedAt: new Date(), doctorId: e.doctorId ?? req.user.id });
  await audit(req, 'complete_visit', 'encounter', e.id);
  emitQueue();
  await notify([await patientUserId(e.patientId)], {
    title: 'Visit complete',
    body: 'Your visit summary, prescriptions and next appointment are in your CareLink account.',
    link: '/portal/visits',
  });
  res.json(updated);
});

/** Manual vitals (nurse typing values, or full manual entry if no device). */
r.post('/encounters/:id/vitals', requireRole('NURSE', 'DOCTOR'), async (req, res) => {
  const e = await getEncounter(req.params.id);
  if (!OPEN.includes(e.status)) throw new HttpError(409, 'This visit is closed');
  const values = cleanValues(req.body?.values);
  delete values.bmi;
  const bmi = computeBmi(values.height, values.weight);
  if (bmi) values.bmi = bmi;
  if (!Object.keys(values).length) throw new HttpError(400, 'Enter at least one value');
  const review = evaluateVitals(values);
  if (review.errors.length) throw new HttpError(400, review.errors.join(' '));
  await withTx((c) => recordObservations(c, { patientId: e.patientId, encounterId: e.id, values, method: 'MANUAL', takenById: req.user.id }));
  await audit(req, 'record_vitals_manual', 'encounter', e.id, { codes: Object.keys(values) });
  emitQueue();
  res.status(201).json({ values, warnings: review.warnings });
});

export default r;
