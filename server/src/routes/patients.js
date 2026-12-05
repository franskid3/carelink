import { Router } from 'express';
import { z } from 'zod';
import { insert, one, q, update } from '../db/index.js';
import { requireRole, STAFF } from '../auth.js';
import { notFound } from '../errors.js';
import { audit } from '../audit.js';
import { dateStr, optStr, reqStr, startOfToday } from './common.js';
import { billingSummary } from './billing.js';

const r = Router();

const patientFields = {
  firstName: reqStr(1, 60),
  lastName: reqStr(1, 60),
  otherNames: optStr(60),
  sex: z.enum(['MALE', 'FEMALE']),
  dateOfBirth: dateStr,
  phone: reqStr(7, 20),
  email: optStr(120),
  address: optStr(300),
  bloodGroup: optStr(5),
  genotype: optStr(5),
  allergies: optStr(300),
  nextOfKinName: optStr(120),
  nextOfKinPhone: optStr(20),
};

async function nextHospitalNumber() {
  const prefix = `FUL-${new Date().getFullYear()}-`;
  const last = await one(
    `SELECT hospital_number FROM patients WHERE hospital_number LIKE $1 ORDER BY hospital_number DESC LIMIT 1`,
    [`${prefix}%`],
  );
  const n = last ? parseInt(last.hospitalNumber.slice(prefix.length), 10) + 1 : 1;
  return `${prefix}${String(n).padStart(5, '0')}`;
}

const OPEN = `('CHECKED_IN','WAITING','IN_CONSULTATION')`;

r.get('/patients', requireRole(...STAFF), async (req, res) => {
  const term = String(req.query.q || '').trim();
  const rows = await q(
    `SELECT p.*, (u.id IS NOT NULL) AS has_account
     FROM patients p LEFT JOIN users u ON u.patient_id = p.id
     WHERE $1 = '' OR p.hospital_number ILIKE $2 OR p.first_name ILIKE $2 OR p.last_name ILIKE $2
        OR (p.first_name || ' ' || p.last_name) ILIKE $2 OR p.phone ILIKE $2
     ORDER BY p.created_at DESC LIMIT 50`,
    [term, `%${term}%`],
  );
  res.json(rows);
});

r.get('/patients/by-number/:hospitalNumber', requireRole(...STAFF), async (req, res) => {
  const p = await one('SELECT * FROM patients WHERE hospital_number = $1', [req.params.hospitalNumber.toUpperCase().trim()]);
  if (!p) throw notFound('Patient');
  const openEncounter = await one(
    `SELECT * FROM encounters WHERE patient_id = $1 AND status IN ${OPEN} AND checked_in_at >= $2
     ORDER BY checked_in_at DESC LIMIT 1`,
    [p.id, startOfToday()],
  );
  res.json({ patient: p, openEncounter });
});

r.post('/patients', requireRole('ADMIN', 'NURSE'), async (req, res) => {
  const d = z.object(patientFields).parse(req.body);
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const p = await insert('patients', { ...d, hospitalNumber: await nextHospitalNumber(), createdById: req.user.id });
      await audit(req, 'register_patient', 'patient', p.id);
      return res.status(201).json(p);
    } catch (err) {
      if (err.code !== '23505' || attempt === 2) throw err;
    }
  }
});

r.patch('/patients/:id', requireRole('ADMIN', 'NURSE'), async (req, res) => {
  const d = z.object(patientFields).partial().parse(req.body);
  const p = await update('patients', req.params.id, d);
  if (!p) throw notFound('Patient');
  await audit(req, 'update_patient', 'patient', p.id, { fields: Object.keys(d) });
  res.json(p);
});

/** Full record, filtered by role. Every view is audited. */
r.get('/patients/:id/record', requireRole(...STAFF), async (req, res) => {
  const id = req.params.id;
  const role = req.user.role;
  const patient = await one(
    `SELECT p.*, (u.id IS NOT NULL) AS has_account FROM patients p LEFT JOIN users u ON u.patient_id = p.id WHERE p.id = $1`,
    [id],
  );
  if (!patient) throw notFound('Patient');
  const isDoctor = role === 'DOCTOR';
  const isNurse = role === 'NURSE';
  const isAdmin = role === 'ADMIN';
  const out = { patient };

  out.encounters = await q(
    `SELECT e.*, d.full_name AS doctor_name, d.room AS doctor_room, n.full_name AS checked_in_by_name
     FROM encounters e LEFT JOIN users d ON d.id = e.doctor_id JOIN users n ON n.id = e.checked_in_by_id
     WHERE e.patient_id = $1 ORDER BY e.checked_in_at DESC LIMIT 100`,
    [id],
  );
  if (isDoctor) {
    out.notes = await q(
      `SELECT c.*, u.full_name AS author_name FROM clinical_notes c JOIN users u ON u.id = c.author_id
       WHERE c.patient_id = $1 ORDER BY c.created_at DESC`,
      [id],
    );
  }
  if (isDoctor || isNurse) {
    out.observations = await q(
      `SELECT o.*, u.full_name AS taken_by_name, d.name AS device_name
       FROM observations o JOIN users u ON u.id = o.taken_by_id LEFT JOIN devices d ON d.id = o.device_id
       WHERE o.patient_id = $1 ORDER BY o.taken_at ASC LIMIT 2000`,
      [id],
    );
    out.prescriptions = await q(
      `SELECT pr.*, u.full_name AS prescriber_name FROM prescriptions pr JOIN users u ON u.id = pr.prescriber_id
       WHERE pr.patient_id = $1 ORDER BY pr.created_at DESC`,
      [id],
    );
  }
  if (isDoctor || isAdmin) {
    out.labs = await q(
      `SELECT l.*, o.full_name AS ordered_by_name, rp.full_name AS reported_by_name
       FROM lab_results l LEFT JOIN users o ON o.id = l.ordered_by_id LEFT JOIN users rp ON rp.id = l.reported_by_id
       WHERE l.patient_id = $1 ORDER BY l.ordered_at DESC`,
      [id],
    );
    out.billing = await billingSummary(id);
  }
  out.appointments = await q(
    `SELECT a.*, u.full_name AS doctor_name FROM appointments a LEFT JOIN users u ON u.id = a.doctor_id
     WHERE a.patient_id = $1 ORDER BY a.scheduled_at DESC`,
    [id],
  );
  await audit(req, 'view_record', 'patient', id);
  res.json(out);
});

export default r;
