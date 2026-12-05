// Mirrors server/src/vitals-rules.js
export const VITALS = {
  systolic: { label: 'Systolic', unit: 'mmHg', possible: [50, 260], normal: [90, 140] },
  diastolic: { label: 'Diastolic', unit: 'mmHg', possible: [30, 160], normal: [60, 90] },
  heart_rate: { label: 'Heart rate', unit: '/min', possible: [20, 250], normal: [50, 120] },
  spo2: { label: 'SpO₂', unit: '%', possible: [50, 100], normal: [94, 100] },
  temperature: { label: 'Temperature', unit: '°C', possible: [30, 43], normal: [36, 37.9] },
  resp_rate: { label: 'Resp. rate', unit: '/min', possible: [4, 60], normal: [12, 20] },
  height: { label: 'Height', unit: 'cm', possible: [30, 250] },
  weight: { label: 'Weight', unit: 'kg', possible: [1, 350] },
  bmi: { label: 'BMI', unit: 'kg/m²', possible: [8, 90], normal: [18.5, 24.9] },
};

export function flagOf(code, value) {
  const d = VITALS[code];
  if (!d || value == null) return null;
  if (value < d.possible[0] || value > d.possible[1]) return 'error';
  if (d.normal && value < d.normal[0]) return 'low';
  if (d.normal && value > d.normal[1]) return 'high';
  return 'ok';
}

export function computeBmi(h, w) {
  const hn = Number(h);
  const wn = Number(w);
  if (!hn || !wn) return null;
  return Math.round((wn / (hn / 100) ** 2) * 10) / 10;
}

/** Latest observation per code. */
export function latestByCode(observations = []) {
  const out = {};
  for (const o of observations) {
    if (!out[o.code] || new Date(o.takenAt) > new Date(out[o.code].takenAt)) out[o.code] = o;
  }
  return out;
}
