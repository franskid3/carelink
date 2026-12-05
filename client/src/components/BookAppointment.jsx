import { useEffect, useState } from 'react';
import { get, post } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ErrorBox, Field } from './ui.jsx';

export default function BookAppointment({ patientId, onDone, onCancel }) {
  const { user } = useAuth();
  const [doctors, setDoctors] = useState([]);
  const [f, setF] = useState({ when: '', reason: 'Follow-up consultation', doctorId: user.role === 'DOCTOR' ? user.id : '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    get('/staff/doctors').then(setDoctors).catch(() => {});
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const a = await post('/appointments', { patientId, scheduledAt: new Date(f.when).toISOString(), reason: f.reason, doctorId: f.doctorId || null });
      onDone(a);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit}>
      <ErrorBox error={error} />
      <div className="form-grid mt">
        <Field label="Date and time"><input type="datetime-local" value={f.when} onChange={(e) => setF({ ...f, when: e.target.value })} required /></Field>
        <Field label="Doctor">
          <select value={f.doctorId} onChange={(e) => setF({ ...f, doctorId: e.target.value })}>
            <option value="">Any doctor</option>
            {doctors.map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}
          </select>
        </Field>
        <Field label="Reason" full><input value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} required /></Field>
      </div>
      <div className="form-actions">
        {onCancel && <button type="button" className="btn" onClick={onCancel}>Cancel</button>}
        <button className="btn btn-primary" disabled={busy}>Book appointment</button>
      </div>
    </form>
  );
}
