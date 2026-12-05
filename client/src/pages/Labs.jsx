import { useState } from 'react';
import { Link } from 'react-router-dom';
import { get, patch } from '../api.js';
import { useLoad } from '../hooks.js';
import { fmtDateTime } from '../util.js';
import { useToast } from '../components/Toasts.jsx';
import { Empty, ErrorBox, Field, LabFlag, Loading, Modal, Tabs } from '../components/ui.jsx';

function ResultForm({ lab, onDone, onCancel }) {
  const [f, setF] = useState({ result: '', unit: '', referenceRange: '', flag: 'NORMAL', comment: '' });
  const [error, setError] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    try {
      await patch(`/labs/${lab.id}/result`, f);
      onDone();
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <form onSubmit={submit}>
      <p className="muted">{lab.testName} for {lab.firstName} {lab.lastName} ({lab.hospitalNumber})</p>
      <ErrorBox error={error} />
      <div className="form-grid mt">
        <Field label="Result" full><input value={f.result} onChange={set('result')} required /></Field>
        <Field label="Unit"><input value={f.unit} onChange={set('unit')} /></Field>
        <Field label="Reference range"><input value={f.referenceRange} onChange={set('referenceRange')} /></Field>
        <Field label="Flag">
          <select value={f.flag} onChange={set('flag')}>{['NORMAL', 'LOW', 'HIGH', 'ABNORMAL'].map((x) => <option key={x} value={x}>{x.toLowerCase()}</option>)}</select>
        </Field>
        <Field label="Comment"><input value={f.comment} onChange={set('comment')} /></Field>
      </div>
      <div className="form-actions"><button type="button" className="btn" onClick={onCancel}>Cancel</button><button className="btn btn-primary">Save result</button></div>
    </form>
  );
}

export default function Labs() {
  const [tab, setTab] = useState('ORDERED');
  const [entering, setEntering] = useState(null);
  const toast = useToast();
  const { data, loading, error, reload } = useLoad(() => get(`/labs?status=${tab}`), [tab]);
  return (
    <>
      <div className="page-head"><div><h1>Lab results</h1><p>Enter results for tests ordered by doctors. Patients are notified when a result is saved.</p></div></div>
      <Tabs tabs={[['ORDERED', 'Pending'], ['RESULTED', 'Resulted']]} active={tab} onChange={setTab} />
      <div className="card">
        <ErrorBox error={error} />
        {loading ? <Loading /> : !data.length ? <Empty>{tab === 'ORDERED' ? 'No pending tests.' : 'No results yet.'}</Empty> : (
          <div className="table-wrap"><table>
            <thead><tr><th>Patient</th><th>Test</th><th>Ordered</th>{tab === 'RESULTED' && <><th>Result</th><th>Flag</th></>}<th /></tr></thead>
            <tbody>
              {data.map((l) => (
                <tr key={l.id}>
                  <td><Link to={`/patients/${l.patientId}`}>{l.firstName} {l.lastName}</Link><div className="small muted">{l.hospitalNumber}</div></td>
                  <td><strong>{l.testName}</strong></td>
                  <td className="small">{fmtDateTime(l.orderedAt)}<div className="muted">{l.orderedByName}</div></td>
                  {tab === 'RESULTED' && <><td>{l.result} {l.unit}</td><td><LabFlag flag={l.flag} /></td></>}
                  <td>{tab === 'ORDERED' && <button className="btn btn-sm btn-primary" onClick={() => setEntering(l)}>Enter result</button>}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>
      {entering && (
        <Modal title="Enter lab result" onClose={() => setEntering(null)}>
          <ResultForm lab={entering} onCancel={() => setEntering(null)} onDone={() => { setEntering(null); toast('Result saved', 'The patient and doctor have been notified.'); reload(); }} />
        </Modal>
      )}
    </>
  );
}
