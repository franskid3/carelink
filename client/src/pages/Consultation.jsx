import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { get, post } from '../api.js';
import { useLoad } from '../hooks.js';
import { fmtDateTime, fmtTime } from '../util.js';
import { latestByCode } from '../vitals.js';
import VitalsChart from '../components/VitalsChart.jsx';
import BookAppointment from '../components/BookAppointment.jsx';
import { useToast } from '../components/Toasts.jsx';
import { Empty, ErrorBox, Field, Loading, PatientBanner, StatusBadge, VitalsGrid } from '../components/ui.jsx';
import { LabTable, NotesList, PrescriptionTable } from './PatientRecord.jsx';

const COMMON_TESTS = [
  'Full blood count (FBC)', 'Malaria parasite (MP)', 'Widal test', 'Urinalysis', 'Fasting blood sugar', 'Random blood sugar',
  'HbA1c', 'Lipid profile', 'Liver function test (LFT)', 'Electrolytes, urea and creatinine (E/U/Cr)', 'Genotype',
  'HIV screening', 'Hepatitis B surface antigen', 'Pregnancy test', 'Stool microscopy',
];
const FREQUENCIES = ['Once daily', 'Twice daily', 'Three times daily', 'Every 8 hours', 'Every 6 hours', 'At night', 'As needed'];
const ROUTES = ['Oral', 'IV', 'IM', 'Subcutaneous', 'Topical', 'Inhaled', 'Rectal', 'Eye drops'];

function NoteForm({ encounterId, onSaved }) {
  const empty = { complaint: '', history: '', examination: '', assessment: '', icdCode: '', plan: '' };
  const [f, setF] = useState(empty);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      await post(`/encounters/${encounterId}/notes`, f);
      setF(empty);
      onSaved();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="stack" style={{ gap: 10 }}>
      <ErrorBox error={error} />
      <Field label="Presenting complaint"><textarea value={f.complaint} onChange={set('complaint')} rows={2} /></Field>
      <Field label="History"><textarea value={f.history} onChange={set('history')} rows={3} /></Field>
      <Field label="Examination"><textarea value={f.examination} onChange={set('examination')} rows={3} /></Field>
      <div className="form-grid" style={{ gridTemplateColumns: '1fr 140px' }}>
        <Field label="Assessment / diagnosis"><input value={f.assessment} onChange={set('assessment')} /></Field>
        <Field label="ICD-10 code"><input value={f.icdCode} onChange={set('icdCode')} placeholder="e.g. B54" /></Field>
      </div>
      <Field label="Plan"><textarea value={f.plan} onChange={set('plan')} rows={3} /></Field>
      <div className="form-actions"><button className="btn btn-primary" onClick={save} disabled={busy}>Save note</button></div>
    </div>
  );
}

function PrescribeForm({ encounterId, allergies, onSaved }) {
  const empty = { drug: '', dose: '', route: 'Oral', frequency: 'Twice daily', duration: '5 days', instructions: '' };
  const [f, setF] = useState(empty);
  const [error, setError] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const allergyHit = allergies && f.drug && allergies.toLowerCase().split(/[,;]/).some((a) => a.trim() && f.drug.toLowerCase().includes(a.trim().toLowerCase().slice(0, 5)));
  const save = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await post(`/encounters/${encounterId}/prescriptions`, f);
      setF(empty);
      onSaved();
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <form onSubmit={save}>
      <ErrorBox error={error} />
      {allergyHit && <div className="alert alert-error mb">Allergy warning: the patient is allergic to {allergies}.</div>}
      <div className="form-grid">
        <Field label="Drug"><input value={f.drug} onChange={set('drug')} required placeholder="e.g. Amoxicillin" /></Field>
        <Field label="Dose"><input value={f.dose} onChange={set('dose')} required placeholder="e.g. 500 mg" /></Field>
        <Field label="Route"><select value={f.route} onChange={set('route')}>{ROUTES.map((r) => <option key={r}>{r}</option>)}</select></Field>
        <Field label="Frequency"><select value={f.frequency} onChange={set('frequency')}>{FREQUENCIES.map((r) => <option key={r}>{r}</option>)}</select></Field>
        <Field label="Duration"><input value={f.duration} onChange={set('duration')} required /></Field>
        <Field label="Instructions"><input value={f.instructions} onChange={set('instructions')} placeholder="e.g. after meals" /></Field>
      </div>
      <div className="form-actions"><button className="btn btn-primary">Add prescription</button></div>
    </form>
  );
}

export default function Consultation() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { data: e, loading, error, reload } = useLoad(() => get(`/encounters/${id}`), [id]);
  const { data: record } = useLoad(() => (e ? get(`/patients/${e.patientId}/record`) : Promise.resolve(null)), [e?.patientId]);
  const [testName, setTestName] = useState('');
  const [booked, setBooked] = useState(false);

  if (loading) return <Loading />;
  if (error) return <ErrorBox error={error} />;

  const patient = { ...e, id: e.patientId };
  const visitVitals = latestByCode(e.observations);
  const previousNotes = (record?.notes || []).filter((n) => n.encounterId !== e.id);

  const orderLab = async (ev) => {
    ev.preventDefault();
    try {
      await post(`/encounters/${e.id}/lab-orders`, { testName });
      setTestName('');
      toast('Lab test ordered', testName);
      reload();
    } catch (err) {
      toast('Could not order test', err.message);
    }
  };

  const complete = async () => {
    if (!window.confirm('Complete this visit? The patient will be notified.')) return;
    await post(`/encounters/${e.id}/complete`);
    toast('Visit completed');
    navigate('/queue');
  };

  return (
    <>
      <div className="card mb">
        <PatientBanner patient={patient} large>
          <div className="row">
            <StatusBadge status={e.status} />
            {e.status !== 'COMPLETED' && <button className="btn btn-primary" onClick={complete}>Complete visit</button>}
          </div>
        </PatientBanner>
        <p className="small muted mt">Queue #{e.queueNumber ?? '–'} · checked in {fmtTime(e.checkedInAt)} by {e.checkedInByName}{e.calledAt ? ` · called in ${fmtTime(e.calledAt)}` : ''}</p>
      </div>

      <div className="grid grid-2">
        <div className="stack">
          <div className="card">
            <div className="card-head"><h2>Vitals this visit</h2></div>
            <VitalsGrid values={visitVitals} showSource />
          </div>
          <div className="card">
            <div className="card-head"><h2>Trends</h2></div>
            {record ? <VitalsChart observations={record.observations} /> : <Loading />}
          </div>
          <div className="card">
            <div className="card-head"><h2>Previous notes</h2></div>
            {!record ? <Loading /> : previousNotes.length ? <NotesList notes={previousNotes.slice(0, 5)} /> : <Empty>No previous notes.</Empty>}
          </div>
          <div className="card">
            <div className="card-head"><h2>Lab history</h2></div>
            {record ? <LabTable items={record.labs} /> : <Loading />}
          </div>
        </div>

        <div className="stack">
          <div className="card">
            <div className="card-head"><h2>Consultation note</h2></div>
            <NotesList notes={e.notes} />
            <NoteForm encounterId={e.id} onSaved={() => { toast('Note saved'); reload(); }} />
          </div>
          <div className="card">
            <div className="card-head"><h2>Prescriptions</h2></div>
            <PrescriptionTable items={e.prescriptions} />
            <div className="mt"><PrescribeForm encounterId={e.id} allergies={e.allergies} onSaved={() => { toast('Prescription added'); reload(); }} /></div>
          </div>
          <div className="card">
            <div className="card-head"><h2>Lab orders</h2></div>
            <LabTable items={e.labs} />
            <form className="row mt" onSubmit={orderLab}>
              <input list="tests" value={testName} onChange={(ev) => setTestName(ev.target.value)} placeholder="Test name" required style={{ flex: 1, minWidth: 200 }} />
              <datalist id="tests">{COMMON_TESTS.map((t) => <option key={t} value={t} />)}</datalist>
              <button className="btn btn-primary">Order test</button>
            </form>
          </div>
          <div className="card">
            <div className="card-head"><h2>Next appointment</h2></div>
            {booked ? <div className="alert alert-ok">Appointment booked. The patient has been notified.</div> : (
              <BookAppointment patientId={e.patientId} onDone={(a) => { setBooked(true); toast('Appointment booked', fmtDateTime(a.scheduledAt)); }} />
            )}
          </div>
        </div>
      </div>
    </>
  );
}
