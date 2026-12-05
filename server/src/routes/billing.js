import { Router } from 'express';
import { z } from 'zod';
import { insert, one, q } from '../db/index.js';
import { requireRole } from '../auth.js';
import { notFound } from '../errors.js';
import { audit } from '../audit.js';
import { notify, patientUserId } from '../notify.js';
import { reqStr } from './common.js';

const r = Router();

/** Positive balance = credit on the patient's account. Negative = amount owed. */
export async function billingSummary(patientId) {
  const transactions = await q(
    `SELECT t.*, u.full_name AS created_by_name FROM transactions t JOIN users u ON u.id = t.created_by_id
     WHERE t.patient_id = $1 ORDER BY t.created_at DESC`,
    [patientId],
  );
  const balanceKobo = transactions.reduce((s, t) => s + (t.type === 'CHARGE' ? -t.amountKobo : t.amountKobo), 0);
  return { balanceKobo, transactions };
}

r.get('/billing/:patientId', requireRole('ADMIN', 'DOCTOR'), async (req, res) => {
  const p = await one('SELECT id FROM patients WHERE id = $1', [req.params.patientId]);
  if (!p) throw notFound('Patient');
  res.json(await billingSummary(p.id));
});

r.post('/billing/:patientId', requireRole('ADMIN'), async (req, res) => {
  const p = await one('SELECT id FROM patients WHERE id = $1', [req.params.patientId]);
  if (!p) throw notFound('Patient');
  const d = z
    .object({
      type: z.enum(['CHARGE', 'PAYMENT', 'CREDIT']),
      amount: z.coerce.number().positive().max(100_000_000),
      description: reqStr(2, 200),
    })
    .parse(req.body);
  const t = await insert('transactions', {
    patientId: p.id,
    type: d.type,
    amountKobo: Math.round(d.amount * 100),
    description: d.description,
    createdById: req.user.id,
  });
  await audit(req, 'billing_entry', 'transaction', t.id, { type: d.type, amount: d.amount });
  const summary = await billingSummary(p.id);
  const verb = { CHARGE: 'charged', PAYMENT: 'received', CREDIT: 'credited' }[d.type];
  await notify([await patientUserId(p.id)], {
    title: 'Account updated',
    body: `₦${d.amount.toLocaleString('en-NG')} ${verb}: ${d.description}.`,
    link: '/portal/billing',
  });
  res.status(201).json(summary);
});

export default r;
