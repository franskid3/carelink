import { useState } from 'react';
import { get, patch, post } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useLoad } from '../hooks.js';
import { ROLE_LABEL, fmtDate } from '../util.js';
import { useToast } from '../components/Toasts.jsx';
import { ErrorBox, Field, Loading, Modal, StatusBadge } from '../components/ui.jsx';

function AddStaff({ onDone, onCancel }) {
  const [f, setF] = useState({ fullName: '', email: '', phone: '', role: 'NURSE', licenseNumber: '', room: '', password: '' });
  const [error, setError] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    try {
      await post('/users', f);
      onDone();
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <form onSubmit={submit}>
      <ErrorBox error={error} />
      <div className="form-grid mt">
        <Field label="Full name" full><input value={f.fullName} onChange={set('fullName')} required /></Field>
        <Field label="Role"><select value={f.role} onChange={set('role')}><option value="NURSE">Nurse</option><option value="DOCTOR">Doctor</option><option value="ADMIN">Administrator</option></select></Field>
        <Field label="Licence number"><input value={f.licenseNumber} onChange={set('licenseNumber')} /></Field>
        <Field label="Email"><input type="email" value={f.email} onChange={set('email')} required /></Field>
        <Field label="Phone"><input value={f.phone} onChange={set('phone')} /></Field>
        {f.role === 'DOCTOR' && <Field label="Consulting room"><input value={f.room} onChange={set('room')} placeholder="e.g. Consulting Room 3" /></Field>}
        <Field label="Temporary password" hint="At least 8 characters"><input value={f.password} onChange={set('password')} required minLength={8} /></Field>
      </div>
      <div className="form-actions"><button type="button" className="btn" onClick={onCancel}>Cancel</button><button className="btn btn-primary">Create account</button></div>
    </form>
  );
}

export default function Users() {
  const { user: me } = useAuth();
  const toast = useToast();
  const { data, loading, error, reload } = useLoad(() => get('/users'), []);
  const [adding, setAdding] = useState(false);

  const change = async (u, body, msg) => {
    try {
      await patch(`/users/${u.id}`, body);
      toast(msg);
      reload();
    } catch (e) {
      toast('Update failed', e.message);
    }
  };

  return (
    <>
      <div className="page-head">
        <div><h1>Staff</h1><p>Approve registrations, set roles and consulting rooms.</p></div>
        <button className="btn btn-primary" onClick={() => setAdding(true)}>Add staff</button>
      </div>
      <div className="card">
        <ErrorBox error={error} />
        {loading ? <Loading /> : (
          <div className="table-wrap"><table>
            <thead><tr><th>Name</th><th>Role</th><th>Licence</th><th>Room</th><th>Status</th><th>Joined</th><th /></tr></thead>
            <tbody>
              {data.map((u) => (
                <tr key={u.id}>
                  <td><strong>{u.fullName}</strong><div className="small muted">{u.email} · {u.phone}</div></td>
                  <td>
                    {u.id === me.id ? ROLE_LABEL[u.role] : (
                      <select value={u.role} onChange={(e) => change(u, { role: e.target.value }, 'Role updated')} style={{ width: 'auto' }}>
                        <option value="NURSE">Nurse</option><option value="DOCTOR">Doctor</option><option value="ADMIN">Administrator</option>
                      </select>
                    )}
                  </td>
                  <td className="small">{u.licenseNumber || '—'}</td>
                  <td>
                    {u.role === 'DOCTOR' ? (
                      <input defaultValue={u.room || ''} placeholder="Room" style={{ width: 150 }} onBlur={(e) => e.target.value !== (u.room || '') && change(u, { room: e.target.value }, 'Room updated')} />
                    ) : '—'}
                  </td>
                  <td><StatusBadge status={u.status} /></td>
                  <td className="small">{fmtDate(u.createdAt)}</td>
                  <td>
                    {u.id !== me.id && (
                      <div className="row">
                        {u.status !== 'ACTIVE' && <button className="btn btn-sm btn-primary" onClick={() => change(u, { status: 'ACTIVE' }, `${u.fullName} approved`)}>{u.status === 'PENDING' ? 'Approve' : 'Enable'}</button>}
                        {u.status !== 'DISABLED' && <button className="btn btn-sm" onClick={() => change(u, { status: 'DISABLED' }, `${u.fullName} disabled`)}>{u.status === 'PENDING' ? 'Reject' : 'Disable'}</button>}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>
      {adding && <Modal title="Add staff member" onClose={() => setAdding(false)}><AddStaff onCancel={() => setAdding(false)} onDone={() => { setAdding(false); toast('Staff account created'); reload(); }} /></Modal>}
    </>
  );
}
