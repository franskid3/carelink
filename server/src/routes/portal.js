import { Router } from 'express';
import { one, q } from '../db/index.js';
import { requireRole } from '../auth.js';
import { HttpError } from '../errors.js';
import { latestByCode } from '../vitals-rules.js';
import { billingSummary } from './billing.js';
import { startOfToday } from './common.js';

const r = Router();
r.use('/portal', requireRole('PATIENT'), (req, res, next) => {
  if (!req.user.patientId) throw new HttpError(400, 'This account is not linked to a patient record');
  next();
});

const pid = (req) => req.user.patientId;

r.get('/portal/summary', async (req, res) => {
  const id = pid(req);
  const patient = await one('SELECT * FROM patients WHERE id = $1', [id]);
  const nextAppointment = await one(
    `SELECT a.*, u.full_name AS doctor_name FROM appointments a LEFT JOIN users u ON u.id = a.doctor_id
     WHERE a.patient_id = $1 AND a.status = 'SCHEDULED' AND a.scheduled_at >= now() ORDER BY a.scheduled_at LIMIT 1`,
    [id],
  );
  const todayVisit = await one(
    `SELECT e.*, u.full_name AS doctor_name, u.room AS doctor_room FROM encounters e LEFT JOIN users u ON u.id = e.doctor_id
     WHERE e.patient_id = $1 AND e.checked_in_at >= $2 AND e.status IN ('CHECKED_IN','WAITING','IN_CONSULTATION')
     ORDER BY e.checked_in_at DESC LIMIT 1`,
    [id, startOfToday()],
  );
  if (todayVisit?.status === 'WAITING') {
    const ahead = await one(
      `SELECT COUNT(*)::int AS n FROM encounters WHERE status = 'WAITING' AND checked_in_at >= $1 AND queue_number < $2`,
      [startOfToday(), todayVisit.queueNumber],
    );
    todayVisit.ahead = ahead.n;
  }
  const obs = await q(`SELECT * FROM observations WHERE patient_id = $1 ORDER BY taken_at DESC LIMIT 100`, [id]);
  const { balanceKobo } = await billingSummary(id);
  const counts = await one(
    `SELECT (SELECT COUNT(*) FROM prescriptions WHERE patient_id = $1 AND status = 'ACTIVE')::int AS active_prescriptions,
            (SELECT COUNT(*) FROM lab_results WHERE patient_id = $1 AND status = 'ORDERED')::int AS pending_labs`,
    [id],
  );
  res.json({ patient, nextAppointment, todayVisit, latestVitals: latestByCode(obs), balanceKobo, ...counts });
});

r.get('/portal/visits', async (req, res) => {
  const visits = await q(
    `SELECT e.id, e.status, e.checked_in_at, e.completed_at, e.reason, u.full_name AS doctor_name
     FROM encounters e LEFT JOIN users u ON u.id = e.doctor_id WHERE e.patient_id = $1 ORDER BY e.checked_in_at DESC`,
    [pid(req)],
  );
  // Patients see the doctor's assessment and plan, not the full working notes.
  const notes = await q(
    `SELECT encounter_id, assessment, plan, created_at FROM clinical_notes WHERE patient_id = $1 ORDER BY created_at`,
    [pid(req)],
  );
  for (const v of visits) v.summary = notes.filter((n) => n.encounterId === v.id);
  res.json(visits);
});

r.get('/portal/vitals', async (req, res) => {
  res.json(await q(`SELECT code, value, unit, method, taken_at FROM observations WHERE patient_id = $1 ORDER BY taken_at`, [pid(req)]));
});

r.get('/portal/prescriptions', async (req, res) => {
  res.json(
    await q(
      `SELECT pr.*, u.full_name AS prescriber_name FROM prescriptions pr JOIN users u ON u.id = pr.prescriber_id
       WHERE pr.patient_id = $1 ORDER BY pr.created_at DESC`,
      [pid(req)],
    ),
  );
});

r.get('/portal/labs', async (req, res) => {
  res.json(await q(`SELECT * FROM lab_results WHERE patient_id = $1 ORDER BY ordered_at DESC`, [pid(req)]));
});

r.get('/portal/appointments', async (req, res) => {
  res.json(
    await q(
      `SELECT a.*, u.full_name AS doctor_name FROM appointments a LEFT JOIN users u ON u.id = a.doctor_id
       WHERE a.patient_id = $1 ORDER BY a.scheduled_at DESC`,
      [pid(req)],
    ),
  );
});

r.get('/portal/billing', async (req, res) => {
  const summary = await billingSummary(pid(req));
  summary.transactions = summary.transactions.map(({ createdByName, ...t }) => t); // eslint-disable-line no-unused-vars
  res.json(summary);
});

export default r;
