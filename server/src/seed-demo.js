// Demo data for the prototype. All people and records here are fictional.
import bcrypt from 'bcryptjs';
import { insert, one, withTx } from './db/index.js';
import { hashToken } from './device-hub.js';
import { config } from './config.js';
import { computeBmi, recordObservations } from './vitals-rules.js';

const daysAgo = (n, hour = 10) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(hour, 0, 0, 0);
  return d;
};
const daysAhead = (n, hour = 10) => daysAgo(-n, hour);

export async function seedDemo() {
  if (await one('SELECT id FROM patients LIMIT 1')) {
    console.log('Demo seed skipped: patients already exist');
    return;
  }
  const year = new Date().getFullYear();
  const hn = (n) => `FUL-${year}-${String(n).padStart(5, '0')}`;

  await withTx(async (c) => {
    const pw = (p) => bcrypt.hash(p, 10);
    const admin = await one(`SELECT id FROM users WHERE role = 'ADMIN' ORDER BY created_at LIMIT 1`, [], c);

    const doctor = await insert('users', {
      fullName: 'Dr. Amina Bello', email: 'doctor@carelink.test', role: 'DOCTOR', status: 'ACTIVE',
      licenseNumber: 'MDCN/R/12345', phone: '08030000001', room: 'Consulting Room 1', passwordHash: await pw('Doctor123!'),
    }, c);
    await insert('users', {
      fullName: 'Dr. Chukwuemeka Obi', email: 'doctor2@carelink.test', role: 'DOCTOR', status: 'ACTIVE',
      licenseNumber: 'MDCN/R/67890', phone: '08030000002', room: 'Consulting Room 2', passwordHash: await pw('Doctor123!'),
    }, c);
    const nurse = await insert('users', {
      fullName: 'Nurse Grace Audu', email: 'nurse@carelink.test', role: 'NURSE', status: 'ACTIVE',
      licenseNumber: 'NMCN/RN/54321', phone: '08030000003', passwordHash: await pw('Nurse123!'),
    }, c);
    await insert('users', {
      fullName: 'Nurse Halima Yusuf', email: 'pending.nurse@carelink.test', role: 'NURSE', status: 'PENDING',
      licenseNumber: 'NMCN/RN/99887', phone: '08030000004', passwordHash: await pw('Nurse123!'),
    }, c);

    const device = await insert('devices', {
      code: 'STATION-1', name: 'Vitals monitor 1', station: 'Triage station 1', tokenHash: hashToken(config.demoDeviceToken),
    }, c);

    const patients = [
      { n: 1, firstName: 'Musa', lastName: 'Ibrahim', sex: 'MALE', dateOfBirth: '1988-04-12', phone: '08031234567',
        bloodGroup: 'O+', genotype: 'AA', allergies: 'Penicillin', address: 'Shabu Road, Lafia', account: true,
        bp: [[128, 84], [134, 86], [131, 82]], hr: [78, 82, 76], temp: [36.8, 37.2, 36.7], spo2: [98, 97, 98], height: 175, weight: [82, 81, 80] },
      { n: 2, firstName: 'Blessing', lastName: 'Okafor', sex: 'FEMALE', dateOfBirth: '1995-09-23', phone: '08061234567',
        bloodGroup: 'A+', genotype: 'AS', allergies: null, address: 'Bukan Sidi, Lafia', account: true,
        bp: [[112, 72], [118, 76]], hr: [84, 88], temp: [37.9, 36.9], spo2: [99, 98], height: 163, weight: [61, 62] },
      { n: 3, firstName: 'Yakubu', lastName: 'Danjuma', sex: 'MALE', dateOfBirth: '1962-01-30', phone: '08051112233',
        bloodGroup: 'B+', genotype: 'AA', allergies: 'Sulfa drugs', address: 'Tudun Kauri, Lafia', account: false,
        bp: [[158, 96], [149, 92], [142, 88]], hr: [72, 70, 74], temp: [36.6, 36.5, 36.8], spo2: [96, 96, 97], height: 170, weight: [88, 87, 86] },
    ];

    for (const p of patients) {
      const patient = await insert('patients', {
        hospitalNumber: hn(p.n), firstName: p.firstName, lastName: p.lastName, sex: p.sex, dateOfBirth: p.dateOfBirth,
        phone: p.phone, bloodGroup: p.bloodGroup, genotype: p.genotype, allergies: p.allergies, address: p.address,
        nextOfKinName: 'Next of kin', nextOfKinPhone: '08099999999', createdById: nurse.id,
      }, c);
      if (p.account) {
        await insert('users', {
          fullName: `${p.firstName} ${p.lastName}`, role: 'PATIENT', status: 'ACTIVE', phone: p.phone,
          patientId: patient.id, passwordHash: await pw('Patient123!'),
        }, c);
      }

      // Past visits, oldest first, about a month apart
      const visits = p.bp.length;
      for (let i = 0; i < visits; i++) {
        const when = daysAgo((visits - i) * 30);
        const enc = await insert('encounters', {
          patientId: patient.id, status: 'COMPLETED', queueNumber: i + 1, checkedInAt: when, checkedInById: nurse.id,
          sentToWaitingAt: when, calledAt: when, doctorId: doctor.id, completedAt: when,
        }, c);
        const values = {
          systolic: p.bp[i][0], diastolic: p.bp[i][1], heart_rate: p.hr[i], spo2: p.spo2[i], temperature: p.temp[i],
          resp_rate: 16, height: p.height, weight: p.weight[i], bmi: computeBmi(p.height, p.weight[i]),
        };
        await recordObservations(c, { patientId: patient.id, encounterId: enc.id, values, method: 'MANUAL', takenById: nurse.id });
        await c.query('UPDATE observations SET taken_at = $1 WHERE encounter_id = $2', [when, enc.id]);
        if (p.n === 3) {
          await c.query(
            `INSERT INTO clinical_notes (encounter_id, patient_id, author_id, complaint, examination, assessment, icd_code, plan, created_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
            [enc.id, patient.id, doctor.id, 'Routine hypertension review. Occasional headaches.', 'Alert, no oedema. Heart sounds normal.',
              'Essential hypertension, improving control', 'I10', 'Continue amlodipine. Reduce salt intake. Review in 4 weeks.', when],
          );
        } else {
          await c.query(
            `INSERT INTO clinical_notes (encounter_id, patient_id, author_id, complaint, assessment, plan, created_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [enc.id, patient.id, doctor.id, i === 0 ? 'Fever and body aches for 3 days.' : 'Follow-up visit.',
              i === 0 ? 'Uncomplicated malaria' : 'Recovered', i === 0 ? 'Artemether-lumefantrine for 3 days. Fluids. Return if worse.' : 'No further treatment needed.', when],
          );
        }
        if (i === visits - 1) {
          const rx = p.n === 3
            ? ['Amlodipine', '5 mg', 'Oral', 'Once daily', '30 days', 'Take in the morning']
            : ['Paracetamol', '1 g', 'Oral', 'Every 8 hours', '3 days', 'Take after meals'];
          await c.query(
            `INSERT INTO prescriptions (patient_id, encounter_id, prescriber_id, drug, dose, route, frequency, duration, instructions, status, created_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
            [patient.id, enc.id, doctor.id, ...rx, p.n === 3 ? 'ACTIVE' : 'DISPENSED', when],
          );
          await c.query(
            `INSERT INTO lab_results (patient_id, encounter_id, test_name, status, result, unit, reference_range, flag, ordered_by_id, reported_by_id, ordered_at, reported_at)
             VALUES ($1,$2,$3,'RESULTED',$4,$5,$6,$7,$8,$9,$10,$10)`,
            p.n === 3
              ? [patient.id, enc.id, 'Fasting blood sugar', '5.4', 'mmol/L', '3.9–5.5', 'NORMAL', doctor.id, admin?.id ?? doctor.id, when]
              : [patient.id, enc.id, 'Malaria parasite (MP)', 'Positive (+)', null, 'Negative', 'ABNORMAL', doctor.id, admin?.id ?? doctor.id, when],
          );
        }
      }

      // Upcoming appointment and billing
      await insert('appointments', {
        patientId: patient.id, doctorId: doctor.id, scheduledAt: daysAhead(7 + p.n, 9),
        reason: p.n === 3 ? 'Blood pressure review' : 'Follow-up consultation',
      }, c);
      const charges = [['CHARGE', 500000, 'Consultation fee'], ['PAYMENT', 300000, 'Cash payment'], ['CREDIT', p.n === 2 ? 500000 : 0, 'Wallet top-up']];
      for (const [type, amountKobo, description] of charges) {
        if (amountKobo > 0) await insert('transactions', { patientId: patient.id, type, amountKobo, description, createdById: admin?.id ?? nurse.id }, c);
      }
    }
    console.log(`Demo data created. Device STATION-1 (${device.id}).`);
  });
}
