import { Router } from 'express';
import { z } from 'zod';
import { insert, one, q, update } from '../db/index.js';
import { requireRole, STAFF } from '../auth.js';
import { HttpError, notFound } from '../errors.js';
import { audit } from '../audit.js';
import { notify, notifyRole, patientUserId } from '../notify.js';
import { optStr, reqStr, startOfToday } from './common.js';

const r = Router();

async function encounterOr404(id) {
  const e = await one('SELECT * FROM encounters WHERE id = $1', [id]);
  if (!e) throw notFound('Visit');
  return e;
}

// ---- Clinical notes ----
r.post('/encounters/:id/notes', requireRole('DOCTOR'), async (req, res) => {
  const e = await encounterOr404(req.params.id);
  const d = z
    .object({
      complaint: optStr(2000),
      history: optStr(4000),
      examination: optStr(4000),
      assessment: optStr(2000),
      icdCode: optStr(20),
      plan: optStr(4000),
    })
    .parse(req.body);
  if (!Object.values(d).some(Boolean)) throw new HttpError(400, 'The note is empty');
  const note = await insert('clinical_notes', { ...d, encounterId: e.id, patientId: e.patientId, authorId: req.user.id });
  await audit(req, 'add_note', 'encounter', e.id);
  res.status(201).json({ ...note, authorName: req.user.fullName });
});

// ---- Prescriptions ----
r.post('/encounters/:id/prescriptions', requireRole('DOCTOR'), async (req, res) => {
  const e = await encounterOr404(req.params.id);
  const d = z
    .object({
      drug: reqStr(2, 120),
      dose: reqStr(1, 60),
      route: reqStr(1, 40),
      frequency: reqStr(1, 60),
      duration: reqStr(1, 60),
      instructions: optStr(300),
    })
    .parse(req.body);
  const p = await insert('prescriptions', { ...d, encounterId: e.id, patientId: e.patientId, prescriberId: req.user.id });
  await audit(req, 'prescribe', 'prescription', p.id, { drug: d.drug });
  await notify([await patientUserId(e.patientId)], {
    title: 'New prescription',
    body: `${d.drug} ${d.dose}, ${d.frequency} for ${d.duration}.`,
    link: '/portal/prescriptions',
  });
  res.status(201).json(p);
});

r.patch('/prescriptions/:id', requireRole('DOCTOR', 'ADMIN'), async (req, res) => {
  const d = z.object({ status: z.enum(['ACTIVE', 'DISPENSED', 'CANCELLED']) }).parse(req.body);
  const p = await update('prescriptions', req.params.id, d);
  if (!p) throw notFound('Prescription');
  await audit(req, 'update_prescription', 'prescription', p.id, d);
  res.json(p);
});

// ---- Lab orders and results ----
r.post('/encounters/:id/lab-orders', requireRole('DOCTOR'), async (req, res) => {
  const e = await encounterOr404(req.params.id);
  const d = z.object({ testName: reqStr(2, 120) }).parse(req.body);
  const lab = await insert('lab_results', { ...d, encounterId: e.id, patientId: e.patientId, orderedById: req.user.id });
  await audit(req, 'order_lab', 'lab_result', lab.id, d);
  await notifyRole('ADMIN', { title: 'New lab order', body: `${d.testName} was ordered by ${req.user.fullName}.`, link: '/labs' });
  res.status(201).json(lab);
});

r.get('/labs', requireRole('ADMIN', 'DOCTOR'), async (req, res) => {
  const status = req.query.status === 'RESULTED' ? 'RESULTED' : 'ORDERED';
  res.json(
    await q(
      `SELECT l.*, p.first_name, p.last_name, p.hospital_number, o.full_name AS ordered_by_name, rp.full_name AS reported_by_name
       FROM lab_results l JOIN patients p ON p.id = l.patient_id
       LEFT JOIN users o ON o.id = l.ordered_by_id LEFT JOIN users rp ON rp.id = l.reported_by_id
       WHERE l.status = $1 ORDER BY ${status === 'ORDERED' ? 'l.ordered_at ASC' : 'l.reported_at DESC'} LIMIT 200`,
      [status],
    ),
  );
});

r.patch('/labs/:id/result', requireRole('ADMIN', 'DOCTOR'), async (req, res) => {
  const d = z
    .object({
      result: reqStr(1, 500),
      unit: optStr(30),
      referenceRange: optStr(60),
      flag: z.enum(['NORMAL', 'LOW', 'HIGH', 'ABNORMAL']).optional(),
      comment: optStr(500),
    })
    .parse(req.body);
  const lab = await update('lab_results', req.params.id, {
    ...d,
    flag: d.flag ?? null,
    status: 'RESULTED',
    reportedById: req.user.id,
    reportedAt: new Date(),
  });
  if (!lab) throw notFound('Lab test');
  await audit(req, 'report_lab', 'lab_result', lab.id);
  await notify([await patientUserId(lab.patientId)], {
    title: 'Lab result ready',
    body: `Your ${lab.testName} result is ready to view.`,
    link: '/portal/labs',
  });
  if (lab.orderedById && lab.orderedById !== req.user.id) {
    await notify([lab.orderedById], { title: 'Lab result ready', body: `${lab.testName} has been resulted.`, link: `/patients/${lab.patientId}` });
  }
  res.json(lab);
});

// ---- Appointments ----
r.get('/appointments', requireRole(...STAFF), async (req, res) => {
  const params = [startOfToday()];
  let where = `a.scheduled_at >= $1 AND a.status = 'SCHEDULED'`;
  if (req.query.mine === '1' && req.user.role === 'DOCTOR') {
    params.push(req.user.id);
    where += ` AND a.doctor_id = $2`;
  }
  res.json(
    await q(
      `SELECT a.*, p.first_name, p.last_name, p.hospital_number, u.full_name AS doctor_name
       FROM appointments a JOIN patients p ON p.id = a.patient_id LEFT JOIN users u ON u.id = a.doctor_id
       WHERE ${where} ORDER BY a.scheduled_at LIMIT 100`,
      params,
    ),
  );
});

r.post('/appointments', requireRole(...STAFF), async (req, res) => {
  const d = z
    .object({
      patientId: z.string().uuid(),
      scheduledAt: z.coerce.date(),
      reason: reqStr(2, 200),
      doctorId: z.string().uuid().optional().nullable(),
    })
    .parse(req.body);
  if (d.scheduledAt < new Date(Date.now() - 60 * 60 * 1000)) throw new HttpError(400, 'Choose a future date and time');
  const doctorId = d.doctorId ?? (req.user.role === 'DOCTOR' ? req.user.id : null);
  const a = await insert('appointments', { patientId: d.patientId, scheduledAt: d.scheduledAt, reason: d.reason, doctorId });
  await audit(req, 'book_appointment', 'appointment', a.id);
  const when = d.scheduledAt.toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short', timeZone: process.env.TZ || 'Africa/Lagos' });
  await notify([await patientUserId(d.patientId)], { title: 'Appointment booked', body: `${d.reason} on ${when}.`, link: '/portal/appointments' });
  res.status(201).json(a);
});

r.patch('/appointments/:id', requireRole(...STAFF), async (req, res) => {
  const d = z.object({ status: z.enum(['SCHEDULED', 'COMPLETED', 'CANCELLED', 'MISSED']) }).parse(req.body);
  const a = await update('appointments', req.params.id, d);
  if (!a) throw notFound('Appointment');
  await audit(req, 'update_appointment', 'appointment', a.id, d);
  res.json(a);
});

export default r;
