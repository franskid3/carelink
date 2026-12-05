const TZ = 'Africa/Lagos';

export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TZ }) : '—');
export const fmtDateTime = (d) =>
  d ? new Date(d).toLocaleString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: TZ }) : '—';
export const fmtTime = (d) => (d ? new Date(d).toLocaleTimeString('en-NG', { hour: 'numeric', minute: '2-digit', timeZone: TZ }) : '—');
export const fmtDob = (s) => (s ? new Date(`${s}T00:00:00Z`).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—');

export function age(dob) {
  if (!dob) return '';
  const b = new Date(`${dob}T00:00:00Z`);
  const now = new Date();
  let a = now.getUTCFullYear() - b.getUTCFullYear();
  const m = now.getUTCMonth() - b.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < b.getUTCDate())) a--;
  return a;
}

export const naira = (kobo) =>
  `₦${(Math.abs(kobo || 0) / 100).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const fullName = (p) => (p ? `${p.firstName} ${p.otherNames ? `${p.otherNames} ` : ''}${p.lastName}` : '');
export const initials = (name = '') =>
  name.replace(/^(Dr\.|Nurse)\s+/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

export const sexShort = (s) => (s === 'MALE' ? 'M' : s === 'FEMALE' ? 'F' : '');
export const titleCase = (s = '') => s.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
export const minutesSince = (d) => (d ? Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 60000)) : 0);

export const ROLE_LABEL = { ADMIN: 'Administrator', DOCTOR: 'Doctor', NURSE: 'Nurse', PATIENT: 'Patient' };
export const STAFF = ['ADMIN', 'DOCTOR', 'NURSE'];
