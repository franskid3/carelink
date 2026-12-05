import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { BRAND } from '../config.js';
import AuthShell from './AuthShell.jsx';
import { ErrorBox, Field } from '../components/ui.jsx';

export default function Login() {
  const { user, login } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  if (user) return <Navigate to="/" replace />;

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(identifier.trim(), password);
      navigate(location.state?.from || '/', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title={`${BRAND.appName}`} subtitle={`${BRAND.college}, ${BRAND.institution}`}>
      <form onSubmit={submit} className="stack" style={{ gap: 14 }}>
        <ErrorBox error={error} />
        <Field label="Email or hospital number" hint="Staff use their email. Patients use their hospital number, e.g. FUL-2026-00001.">
          <input value={identifier} onChange={(e) => setIdentifier(e.target.value)} autoComplete="username" required autoFocus />
        </Field>
        <Field label="Password">
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        </Field>
        <button className="btn btn-primary btn-lg btn-block" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
      <div className="auth-links">
        <Link to="/activate">Patient? Activate your account</Link>
        <Link to="/register">Staff registration</Link>
      </div>
    </AuthShell>
  );
}
