// Vital sign definitions, shared rules and LOINC codes.
// "possible" = outside this the reading is treated as a measurement error and blocked.
// "normal"   = outside this the reading is flagged for the nurse to confirm.

export const VITALS = {
  systolic:    { label: 'Systolic BP',      unit: 'mmHg',  loinc: '8480-6',  possible: [50, 260], normal: [90, 140] },
  diastolic:   { label: 'Diastolic BP',     unit: 'mmHg',  loinc: '8462-4',  possible: [30, 160], normal: [60, 90] },
  heart_rate:  { label: 'Heart rate',       unit: '/min',  loinc: '8867-4',  possible: [20, 250], normal: [50, 120] },
  spo2:        { label: 'SpO₂',             unit: '%',     loinc: '59408-5', possible: [50, 100], normal: [94, 100] },
  temperature: { label: 'Temperature',      unit: '°C',    loinc: '8310-5',  possible: [30, 43],  normal: [36, 37.9] },
  resp_rate:   { label: 'Respiratory rate', unit: '/min',  loinc: '9279-1',  possible: [4, 60],   normal: [12, 20] },
  height:      { label: 'Height',           unit: 'cm',    loinc: '8302-2',  possible: [30, 250] },
  weight:      { label: 'Weight',           unit: 'kg',    loinc: '29463-7', possible: [1, 350] },
  bmi:         { label: 'BMI',              unit: 'kg/m²', loinc: '39156-5', possible: [8, 90],   normal: [18.5, 24.9] },
};

export const DEVICE_CODES = ['systolic', 'diastolic', 'heart_rate', 'spo2', 'temperature'];
export const MANUAL_CODES = ['resp_rate', 'height', 'weight'];

/** Keep only known codes with finite numeric values. */
export function cleanValues(values = {}, allowed = Object.keys(VITALS)) {
  const out = {};
  for (const code of allowed) {
    const raw = values?.[code];
    if (raw === null || raw === undefined || raw === '') continue;
    const n = Number(raw);
    if (Number.isFinite(n)) out[code] = Math.round(n * 10) / 10;
  }
  return out;
}

export function computeBmi(heightCm, weightKg) {
  if (!heightCm || !weightKg) return null;
  const m = heightCm / 100;
  return Math.round((weightKg / (m * m)) * 10) / 10;
}

/** Returns { errors: [...blocking], warnings: [...confirm] } */
export function evaluateVitals(values, quality = {}) {
  const errors = [];
  const warnings = [];
  for (const [code, n] of Object.entries(values)) {
    const def = VITALS[code];
    if (!def) continue;
    if (n < def.possible[0] || n > def.possible[1]) {
      errors.push(`${def.label} of ${n} ${def.unit} is not physiologically possible. Retake the measurement.`);
    } else if (def.normal && (n < def.normal[0] || n > def.normal[1])) {
      warnings.push(`${def.label} ${n} ${def.unit} is outside the usual range (${def.normal[0]}–${def.normal[1]}).`);
    }
  }
  if (values.systolic != null && values.diastolic != null && values.systolic <= values.diastolic) {
    errors.push('Systolic must be higher than diastolic. Retake the blood pressure.');
  }
  if (quality.spo2 === 'poor') warnings.push('Weak SpO₂ signal. Check finger placement and consider retaking.');
  if (quality.bp === 'poor') warnings.push('Noisy blood pressure measurement. Consider retaking with the arm still.');
  if (quality.temperature === 'unsettled') warnings.push('Temperature had not fully settled when measured.');
  return { errors, warnings };
}

/** Insert observation rows for a set of values. */
export async function recordObservations(client, { patientId, encounterId, values, method, takenById, deviceId = null, sessionId = null }) {
  let count = 0;
  for (const [code, value] of Object.entries(values)) {
    const def = VITALS[code];
    if (!def || value == null) continue;
    await client.query(
      `INSERT INTO observations (patient_id, encounter_id, code, value, unit, method, device_id, session_id, taken_by_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [patientId, encounterId, code, value, def.unit, method, deviceId, sessionId, takenById],
    );
    count++;
  }
  return count;
}

/** Latest value per code from a list of observations. */
export function latestByCode(observations) {
  const out = {};
  for (const o of observations) {
    if (!out[o.code] || new Date(o.takenAt) > new Date(out[o.code].takenAt)) out[o.code] = o;
  }
  return out;
}
