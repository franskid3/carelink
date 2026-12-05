import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { get, post } from '../api.js';
import { useAuth } from '../auth.jsx';
import { age, fmtDate, sexShort } from '../util.js';
import PatientForm from '../components/PatientForm.jsx';
import { useToast } from '../components/Toasts.jsx';
import { Empty, ErrorBox, Loading, Modal } from '../components/ui.jsx';

export default function Patients() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [term, setTerm] = useState('');
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      get(`/patients?q=${encodeURIComponent(term)}`).then(setRows).catch((e) => setError(e.message));
    }, 250);
    return () => clearTimeout(t);
  }, [term]);

  const create = async (f) => {
    const p = await post('/patients', f);
    toast('Patient registered', `Hospital number ${p.hospitalNumber}. Give this to the patient.`, 12000);
    navigate(`/patients/${p.id}`);
  };

  return (
    <>
      <div className="page-head">
        <div><h1>Patients</h1><p>Search by name, hospital number or phone.</p></div>
        {['ADMIN', 'NURSE'].includes(user.role) && <button className="btn btn-primary" onClick={() => setAdding(true)}>Register patient</button>}
      </div>
      <div className="card">
        <input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Search patients…" autoFocus style={{ maxWidth: 420 }} />
        <ErrorBox error={error} />
        <div className="table-wrap mt">
          {!rows ? <Loading /> : rows.length === 0 ? <Empty>No patients found.</Empty> : (
            <table>
              <thead><tr><th>Hospital no.</th><th>Name</th><th>Sex / age</th><th>Phone</th><th>Registered</th><th>Portal</th></tr></thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id} className="clickable" onClick={() => navigate(`/patients/${p.id}`)}>
                    <td><strong>{p.hospitalNumber}</strong></td>
                    <td>{p.firstName} {p.lastName}</td>
                    <td>{sexShort(p.sex)}, {age(p.dateOfBirth)}</td>
                    <td>{p.phone}</td>
                    <td>{fmtDate(p.createdAt)}</td>
                    <td>{p.hasAccount ? <span className="badge badge-green">Active</span> : <span className="badge">Not activated</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
      {adding && (
        <Modal title="Register patient" onClose={() => setAdding(false)} wide>
          <PatientForm onSubmit={create} onCancel={() => setAdding(false)} submitLabel="Register" />
        </Modal>
      )}
    </>
  );
}
