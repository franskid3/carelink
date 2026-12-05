import { useEffect } from 'react';
import { age, fullName, sexShort, initials, fmtDob } from '../util.js';
import { VITALS, flagOf } from '../vitals.js';

export function Loading() {
  return <div className="loading"><span className="spinner" /></div>;
}

export function ErrorBox({ error }) {
  if (!error) return null;
  return <div className="alert alert-error">{error}</div>;
}

export function Empty({ children }) {
  return <div className="empty">{children}</div>;
}

export function Field({ label, hint, children, full }) {
  return (
    <div className={`field${full ? ' full' : ''}`}>
      {label && <label>{label}</label>}
      {children}
      {hint && <span className="hint">{hint}</span>}
    </div>
  );
}

export function Modal({ title, onClose, children, wide }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={wide ? { maxWidth: 860 } : undefined} role="dialog" aria-modal="true">
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Tabs({ tabs, active, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map(([key, label]) => (
        <button key={key} role="tab" className={`tab${active === key ? ' active' : ''}`} onClick={() => onChange(key)}>
          {label}
        </button>
      ))}
    </div>
  );
}

export function PatientBanner({ patient, children, large }) {
  if (!patient) return null;
  return (
    <div className="patient-banner">
      <div className={`avatar${large ? ' lg' : ''}`}>{initials(`${patient.firstName} ${patient.lastName}`)}</div>
      <div style={{ flex: 1, minWidth: 200 }}>
        <h2>{fullName(patient)}</h2>
        <div className="meta">
          <span>{patient.hospitalNumber}</span>
          <span>{sexShort(patient.sex)}, {age(patient.dateOfBirth)} yrs</span>
          <span>DOB {fmtDob(patient.dateOfBirth)}</span>
          {patient.bloodGroup && <span>Blood {patient.bloodGroup}</span>}
          {patient.genotype && <span>Genotype {patient.genotype}</span>}
          {patient.phone && <span>{patient.phone}</span>}
        </div>
      </div>
      {patient.allergies ? <span className="allergy">Allergies: {patient.allergies}</span> : <span className="badge">No known allergies</span>}
      {children}
    </div>
  );
}

const ORDER = ['systolic', 'diastolic', 'heart_rate', 'spo2', 'temperature', 'resp_rate', 'height', 'weight', 'bmi'];

/** values: { code: number } or { code: { value, method, takenAt } } */
export function VitalsGrid({ values, showSource }) {
  const entries = ORDER.filter((c) => values?.[c] != null);
  if (!entries.length) return <Empty>No vitals recorded yet.</Empty>;
  const sys = values.systolic?.value ?? values.systolic;
  const dia = values.diastolic?.value ?? values.diastolic;
  const tiles = [];
  if (sys != null && dia != null) {
    const f = [flagOf('systolic', sys), flagOf('diastolic', dia)];
    const flag = f.includes('error') ? 'error' : f.find((x) => x === 'high' || x === 'low') || 'ok';
    tiles.push({ key: 'bp', label: 'Blood pressure', value: `${sys}/${dia}`, unit: 'mmHg', flag, src: values.systolic?.method });
  }
  for (const c of entries) {
    if ((c === 'systolic' || c === 'diastolic') && sys != null && dia != null) continue;
    const raw = values[c];
    const v = raw?.value ?? raw;
    tiles.push({ key: c, label: VITALS[c].label, value: v, unit: VITALS[c].unit, flag: flagOf(c, v), src: raw?.method });
  }
  return (
    <div className="vitals-grid">
      {tiles.map((t) => (
        <div key={t.key} className={`vital ${t.flag !== 'ok' ? t.flag : ''}`}>
          <div className="k">{t.label}{t.flag === 'high' ? ' ↑' : t.flag === 'low' ? ' ↓' : ''}</div>
          <div className="v">{t.value}<small>{t.unit}</small></div>
          {showSource && t.src && <div className="src">{t.src === 'DEVICE' ? 'Device' : 'Manual'}</div>}
        </div>
      ))}
    </div>
  );
}

export function StatusBadge({ status }) {
  const map = {
    CHECKED_IN: ['badge-blue', 'At triage'],
    WAITING: ['badge-gold', 'Waiting'],
    IN_CONSULTATION: ['badge-green', 'With doctor'],
    COMPLETED: ['', 'Completed'],
    CANCELLED: ['badge-red', 'Cancelled'],
    ACTIVE: ['badge-green', 'Active'],
    DISPENSED: ['', 'Dispensed'],
    ORDERED: ['badge-amber', 'Pending'],
    RESULTED: ['badge-green', 'Resulted'],
    SCHEDULED: ['badge-blue', 'Scheduled'],
    MISSED: ['badge-red', 'Missed'],
    PENDING: ['badge-amber', 'Pending approval'],
    DISABLED: ['badge-red', 'Disabled'],
  };
  const [cls, label] = map[status] || ['', status];
  return <span className={`badge ${cls}`}>{label}</span>;
}

export function LabFlag({ flag }) {
  if (!flag) return null;
  const cls = { NORMAL: 'badge-green', HIGH: 'badge-red', LOW: 'badge-amber', ABNORMAL: 'badge-red' }[flag];
  return <span className={`badge ${cls}`}>{flag.toLowerCase()}</span>;
}
