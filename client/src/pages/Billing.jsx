import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { get, post } from '../api.js';
import { useToast } from '../components/Toasts.jsx';
import { Empty, ErrorBox, Field, PatientBanner } from '../components/ui.jsx';
import { BillingView } from './PatientRecord.jsx';

export default function Billing() {
  const [params] = useSearchParams();
  const toast = useToast();
  const [term, setTerm] = useState('');
  const [results, setResults] = useState([]);
  const [patient, setPatient] = useState(null);
  const [billing, setBilling] = useState(null);
  const [f, setF] = useState({ type: 'CHARGE', amount: '', description: '' });
  const [error, setError] = useState('');

  const select = async (p) => {
    setPatient(p);
    setResults([]);
    setTerm('');
    setBilling(await get(`/billing/${p.id}`));
  };

  useEffect(() => {
    const id = params.get('patient');
    if (id) get(`/patients/${id}/record`).then((r) => select(r.patient)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!term.trim()) return setResults([]);
    const t = setTimeout(() => get(`/patients?q=${encodeURIComponent(term)}`).then(setResults).catch(() => {}), 250);
    return () => clearTimeout(t);
  }, [term]);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      setBilling(await post(`/billing/${patient.id}`, f));
      setF({ type: 'CHARGE', amount: '', description: '' });
      toast('Transaction recorded', 'The patient has been notified.');
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <>
      <div className="page-head"><div><h1>Billing</h1><p>Charges, payments and wallet credits. A prototype ledger with no real payment processing.</p></div></div>
      <div className="card mb">
        <input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Find patient by name or hospital number…" style={{ maxWidth: 420 }} />
        {results.length > 0 && (
          <div className="table-wrap mt"><table><tbody>
            {results.map((p) => (
              <tr key={p.id} className="clickable" onClick={() => select(p)}><td><strong>{p.hospitalNumber}</strong></td><td>{p.firstName} {p.lastName}</td><td>{p.phone}</td></tr>
            ))}
          </tbody></table></div>
        )}
      </div>
      {!patient ? <Empty>Choose a patient to view their account.</Empty> : (
        <div className="grid grid-2">
          <div className="card">
            <PatientBanner patient={patient} />
            <div className="mt"><BillingView billing={billing} /></div>
          </div>
          <div className="card">
            <div className="card-head"><h2>New transaction</h2></div>
            <form onSubmit={submit}>
              <ErrorBox error={error} />
              <div className="form-grid">
                <Field label="Type">
                  <select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
                    <option value="CHARGE">Charge (patient owes)</option>
                    <option value="PAYMENT">Payment received</option>
                    <option value="CREDIT">Wallet credit / top-up</option>
                  </select>
                </Field>
                <Field label="Amount (₦)"><input type="number" min="1" step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} required /></Field>
                <Field label="Description" full><input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="e.g. Consultation fee" required /></Field>
              </div>
              <div className="form-actions"><button className="btn btn-primary">Record</button></div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
