import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { post } from '../api.js';
import { useAuth } from '../auth.jsx';
import AuthShell from './AuthShell.jsx';
import { ErrorBox, Field } from '../components/ui.jsx';

export default function Activate() {
  const { setUser } = useAuth();
  const navigate = useNavigate();
  const [f, setF] = useState({ hospitalNumber: '', dateOfBirth: '', phone: '', password: '', confirm: '' });
  const [error, setError] = useState('');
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
      const d = await post('/auth/activate', body);
      setUser(d.user);
      navigate('/');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="Activate patient account" subtitle="Use the details you gave when you registered at the clinic.">
      <form onSubmit={submit} className="stack" style={{ gap: 12 }}>
        <ErrorBox error={error} />
        <Field label="Hospital number"><input value={f.hospitalNumber} onChange={set('hospitalNumber')} placeholder="FUL-2026-00001" required /></Field>
        <div className="form-grid">
          <Field label="Date of birth"><input type="date" value={f.dateOfBirth} onChange={set('dateOfBirth')} required /></Field>
          <Field label="Phone number"><input value={f.phone} onChange={set('phone')} required /></Field>
          <Field label="Choose a password" hint="At least 8 characters"><input type="password" value={f.password} onChange={set('password')} required minLength={8} /></Field>
          <Field label="Confirm password"><input type="password" value={f.confirm} onChange={set('confirm')} required /></Field>
        </div>
        <button className="btn btn-primary btn-lg btn-block" disabled={busy}>{busy ? 'Activating…' : 'Activate account'}</button>
      </form>
      <div className="auth-links"><Link to="/login">Back to sign in</Link></div>
    </AuthShell>
  );
}
