import { useState } from 'react';
import { ErrorBox, Field } from './ui.jsx';

const EMPTY = {
  firstName: '', lastName: '', otherNames: '', sex: 'FEMALE', dateOfBirth: '', phone: '', email: '', address: '',
  bloodGroup: '', genotype: '', allergies: '', nextOfKinName: '', nextOfKinPhone: '',
};

export default function PatientForm({ initial, onSubmit, onCancel, submitLabel = 'Save' }) {
  const [f, setF] = useState({ ...EMPTY, ...Object.fromEntries(Object.entries(initial || {}).filter(([k]) => k in EMPTY).map(([k, v]) => [k, v ?? ''])) });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onSubmit(f);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit}>
      <ErrorBox error={error} />
      <div className="form-grid mt">
        <Field label="First name"><input value={f.firstName} onChange={set('firstName')} required /></Field>
        <Field label="Last name"><input value={f.lastName} onChange={set('lastName')} required /></Field>
        <Field label="Other names"><input value={f.otherNames} onChange={set('otherNames')} /></Field>
        <Field label="Sex">
          <select value={f.sex} onChange={set('sex')}><option value="FEMALE">Female</option><option value="MALE">Male</option></select>
        </Field>
        <Field label="Date of birth"><input type="date" value={f.dateOfBirth} onChange={set('dateOfBirth')} required /></Field>
        <Field label="Phone"><input value={f.phone} onChange={set('phone')} required /></Field>
        <Field label="Email"><input type="email" value={f.email} onChange={set('email')} /></Field>
        <Field label="Address"><input value={f.address} onChange={set('address')} /></Field>
        <Field label="Blood group">
          <select value={f.bloodGroup} onChange={set('bloodGroup')}>
            <option value="">Unknown</option>
            {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((g) => <option key={g}>{g}</option>)}
          </select>
        </Field>
        <Field label="Genotype">
          <select value={f.genotype} onChange={set('genotype')}>
            <option value="">Unknown</option>
            {['AA', 'AS', 'AC', 'SS', 'SC'].map((g) => <option key={g}>{g}</option>)}
          </select>
        </Field>
        <Field label="Allergies" full hint="Leave blank if none known"><input value={f.allergies} onChange={set('allergies')} /></Field>
        <Field label="Next of kin"><input value={f.nextOfKinName} onChange={set('nextOfKinName')} /></Field>
        <Field label="Next of kin phone"><input value={f.nextOfKinPhone} onChange={set('nextOfKinPhone')} /></Field>
      </div>
      <div className="form-actions">
        {onCancel && <button type="button" className="btn" onClick={onCancel}>Cancel</button>}
        <button className="btn btn-primary" disabled={busy}>{submitLabel}</button>
      </div>
    </form>
  );
}
