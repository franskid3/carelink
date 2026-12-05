import { useState } from 'react';
import { Link } from 'react-router-dom';
import { post } from '../api.js';
import AuthShell from './AuthShell.jsx';
import { ErrorBox, Field } from '../components/ui.jsx';

export default function Register() {
  const [f, setF] = useState({ fullName: '', email: '', phone: '', role: 'NURSE', licenseNumber: '', password: '', confirm: '' });
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    if (f.password !== f.confirm) return setError('The passwords do not match');
    setError('');
    setBusy(true);
    try {
      // eslint-disable-next-line no-unused-vars
      const { confirm, ...body } = f;
      await post('/auth/register', body);
      setDone(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <AuthShell title="Registration received" subtitle="Your account is waiting for approval">
        <div className="alert alert-ok">
          An administrator will verify your licence number and approve your account. You can sign in once it is approved.
        </div>
        <div className="auth-links"><Link to="/login">Back to sign in</Link></div>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Staff registration" subtitle="Doctors and nurses. Accounts are approved by the administrator.">
      <form onSubmit={submit} className="stack" style={{ gap: 12 }}>
        <ErrorBox error={error} />
        <Field label="Full name"><input value={f.fullName} onChange={set('fullName')} placeholder="e.g. Dr. Amina Bello" required /></Field>
        <div className="form-grid">
          <Field label="Role">
            <select value={f.role} onChange={set('role')}>
              <option value="NURSE">Nurse</option>
              <option value="DOCTOR">Doctor</option>
            </select>
          </Field>
          <Field label={f.role === 'DOCTOR' ? 'MDCN number' : 'NMCN number'}><input value={f.licenseNumber} onChange={set('licenseNumber')} required /></Field>
          <Field label="Email"><input type="email" value={f.email} onChange={set('email')} required /></Field>
          <Field label="Phone"><input value={f.phone} onChange={set('phone')} required /></Field>
          <Field label="Password" hint="At least 8 characters"><input type="password" value={f.password} onChange={set('password')} required minLength={8} /></Field>
          <Field label="Confirm password"><input type="password" value={f.confirm} onChange={set('confirm')} required /></Field>
        </div>
        <button className="btn btn-primary btn-lg btn-block" disabled={busy}>{busy ? 'Submitting…' : 'Register'}</button>
      </form>
      <div className="auth-links"><Link to="/login">Back to sign in</Link></div>
    </AuthShell>
  );
}
