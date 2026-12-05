import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { get, patch } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useLoad } from '../hooks.js';
import { fmtDate, fmtDateTime, naira } from '../util.js';
import { latestByCode } from '../vitals.js';
import PatientForm from '../components/PatientForm.jsx';
import BookAppointment from '../components/BookAppointment.jsx';
import VitalsChart from '../components/VitalsChart.jsx';
import { useToast } from '../components/Toasts.jsx';
import { Empty, ErrorBox, LabFlag, Loading, Modal, PatientBanner, StatusBadge, Tabs, VitalsGrid } from '../components/ui.jsx';

export function NotesList({ notes }) {
  if (!notes?.length) return <p className="small muted">No notes for this visit.</p>;
  return notes.map((n) => (
    <div key={n.id} style={{ borderLeft: '3px solid var(--gold-500)', paddingLeft: 12, margin: '10px 0' }}>
      <div className="small muted">{n.authorName} · {fmtDateTime(n.createdAt)}</div>
      {n.complaint && <p><strong>Complaint:</strong> {n.complaint}</p>}
      {n.history && <p><strong>History:</strong> {n.history}</p>}
      {n.examination && <p><strong>Examination:</strong> {n.examination}</p>}
      {n.assessment && <p><strong>Assessment:</strong> {n.assessment}{n.icdCode ? ` (ICD-10 ${n.icdCode})` : ''}</p>}
      {n.plan && <p><strong>Plan:</strong> {n.plan}</p>}
    </div>
  ));
}

export function PrescriptionTable({ items, canUpdate, onChange }) {
  const toast = useToast();
  if (!items?.length) return <Empty>No prescriptions.</Empty>;
  const set = async (id, status) => {
    try {
      await patch(`/prescriptions/${id}`, { status });
      onChange?.();
    } catch (e) {
      toast('Update failed', e.message);
    }
  };
  return (
    <div className="table-wrap"><table>
      <thead><tr><th>Drug</th><th>Dose</th><th>Frequency</th><th>Duration</th><th>Prescribed</th><th>Status</th>{canUpdate && <th />}</tr></thead>
      <tbody>
        {items.map((p) => (
          <tr key={p.id}>
            <td><strong>{p.drug}</strong><div className="small muted">{p.route}{p.instructions ? ` · ${p.instructions}` : ''}</div></td>
            <td>{p.dose}</td><td>{p.frequency}</td><td>{p.duration}</td>
            <td className="small">{fmtDate(p.createdAt)}{p.prescriberName ? <div className="muted">{p.prescriberName}</div> : null}</td>
            <td><StatusBadge status={p.status} /></td>
            {canUpdate && (
              <td>{p.status === 'ACTIVE' && (
                <div className="row"><button className="btn btn-sm" onClick={() => set(p.id, 'DISPENSED')}>Dispensed</button><button className="btn btn-sm btn-ghost" onClick={() => set(p.id, 'CANCELLED')}>Cancel</button></div>
              )}</td>
            )}
          </tr>
        ))}
      </tbody>
    </table></div>
  );
}

export function LabTable({ items }) {
  if (!items?.length) return <Empty>No lab tests.</Empty>;
  return (
    <div className="table-wrap"><table>
      <thead><tr><th>Test</th><th>Result</th><th>Reference</th><th>Flag</th><th>Ordered</th><th>Status</th></tr></thead>
      <tbody>
        {items.map((l) => (
          <tr key={l.id}>
            <td><strong>{l.testName}</strong>{l.comment && <div className="small muted">{l.comment}</div>}</td>
            <td>{l.result ? `${l.result}${l.unit ? ` ${l.unit}` : ''}` : '—'}</td>
            <td className="small">{l.referenceRange || '—'}</td>
            <td><LabFlag flag={l.flag} /></td>
            <td className="small">{fmtDate(l.orderedAt)}</td>
            <td><StatusBadge status={l.status} /></td>
          </tr>
        ))}
      </tbody>
    </table></div>
  );
}

export function BillingView({ billing }) {
  if (!billing) return null;
  const owing = billing.balanceKobo < 0;
  return (
    <>
      <div className="row mb">
        <div className="card stat">
          <div className="label">{owing ? 'Amount owed' : 'Account credit'}</div>
          <div className={`value balance ${owing ? 'owing' : 'credit'}`}>{naira(billing.balanceKobo)}</div>
        </div>
      </div>
      {!billing.transactions.length ? <Empty>No transactions.</Empty> : (
        <div className="table-wrap"><table>
          <thead><tr><th>Date</th><th>Description</th><th>Type</th><th style={{ textAlign: 'right' }}>Amount</th></tr></thead>
          <tbody>
            {billing.transactions.map((t) => (
              <tr key={t.id}>
                <td className="small">{fmtDateTime(t.createdAt)}</td>
                <td>{t.description}</td>
                <td><span className={`badge ${t.type === 'CHARGE' ? 'badge-red' : 'badge-green'}`}>{t.type.toLowerCase()}</span></td>
                <td style={{ textAlign: 'right' }}>{t.type === 'CHARGE' ? '−' : '+'}{naira(t.amountKobo)}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
    </>
  );
}

export function AppointmentTable({ items }) {
  if (!items?.length) return <Empty>No appointments.</Empty>;
  return (
    <div className="table-wrap"><table>
      <thead><tr><th>When</th><th>Reason</th><th>Doctor</th><th>Status</th></tr></thead>
      <tbody>
        {items.map((a) => (
          <tr key={a.id}><td>{fmtDateTime(a.scheduledAt)}</td><td>{a.reason}</td><td>{a.doctorName || 'Any doctor'}</td><td><StatusBadge status={a.status} /></td></tr>
        ))}
      </tbody>
    </table></div>
  );
}

export default function PatientRecord() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const { data: r, loading, error, reload } = useLoad(() => get(`/patients/${id}/record`), [id]);
  const [tab, setTab] = useState('overview');
  const [editing, setEditing] = useState(false);
  const [booking, setBooking] = useState(false);

  if (loading) return <Loading />;
  if (error) return <ErrorBox error={error} />;

  const p = r.patient;
  const latest = latestByCode(r.observations || []);
  const upcoming = (r.appointments || []).filter((a) => a.status === 'SCHEDULED' && new Date(a.scheduledAt) > new Date());
  const tabs = [['overview', 'Overview'], ['visits', 'Visits']];
  if (r.prescriptions) tabs.push(['prescriptions', 'Prescriptions']);
  if (r.labs) tabs.push(['labs', 'Lab results']);
  tabs.push(['appointments', 'Appointments']);
  if (r.billing) tabs.push(['billing', 'Billing']);

  return (
    <>
      <div className="card mb">
        <PatientBanner patient={p} large>
          <div className="row">
            {['NURSE', 'DOCTOR'].includes(user.role) && <button className="btn btn-primary" onClick={() => navigate(`/vitals?hn=${encodeURIComponent(p.hospitalNumber)}`)}>Take vitals</button>}
            <button className="btn" onClick={() => setBooking(true)}>Book appointment</button>
            {['ADMIN', 'NURSE'].includes(user.role) && <button className="btn" onClick={() => setEditing(true)}>Edit details</button>}
          </div>
        </PatientBanner>
        <div className="row small muted mt">
          <span>Next of kin: {p.nextOfKinName || '—'} {p.nextOfKinPhone ? `(${p.nextOfKinPhone})` : ''}</span>
          <span>· Address: {p.address || '—'}</span>
          <span>· Portal: {p.hasAccount ? 'activated' : 'not activated'}</span>
        </div>
      </div>

      <Tabs tabs={tabs} active={tab} onChange={setTab} />

      {tab === 'overview' && (
        <div className="stack">
          {r.observations && (
            <div className="card">
              <div className="card-head"><h2>Latest vitals</h2><span className="small muted">{latest.systolic ? fmtDateTime(latest.systolic.takenAt) : ''}</span></div>
              <VitalsGrid values={latest} showSource />
            </div>
          )}
          {r.observations && (
            <div className="card"><div className="card-head"><h2>Trends</h2></div><VitalsChart observations={r.observations} /></div>
          )}
          <div className="card"><div className="card-head"><h2>Upcoming appointments</h2></div><AppointmentTable items={upcoming} /></div>
        </div>
      )}

      {tab === 'visits' && (
        <div className="card">
          {!r.encounters.length ? <Empty>No visits yet.</Empty> : r.encounters.map((e) => (
            <div key={e.id} style={{ borderBottom: '1px solid var(--line)', padding: '12px 0' }}>
              <div className="row between">
                <div>
                  <strong>{fmtDateTime(e.checkedInAt)}</strong> <StatusBadge status={e.status} />
                  <div className="small muted">Checked in by {e.checkedInByName}{e.doctorName ? ` · Seen by ${e.doctorName}` : ''}</div>
                </div>
                {user.role === 'DOCTOR' && e.status === 'IN_CONSULTATION' && e.doctorId === user.id && (
                  <Link className="btn btn-sm btn-primary" to={`/encounters/${e.id}`}>Open consultation</Link>
                )}
              </div>
              {r.notes && <NotesList notes={r.notes.filter((n) => n.encounterId === e.id)} />}
            </div>
          ))}
        </div>
      )}

      {tab === 'prescriptions' && <div className="card"><PrescriptionTable items={r.prescriptions} canUpdate={user.role === 'DOCTOR'} onChange={reload} /></div>}
      {tab === 'labs' && <div className="card"><LabTable items={r.labs} /></div>}
      {tab === 'appointments' && <div className="card"><AppointmentTable items={r.appointments} /></div>}
      {tab === 'billing' && (
        <div className="card">
          {user.role === 'ADMIN' && <div className="row between mb"><span /><Link className="btn btn-sm" to={`/admin/billing?patient=${p.id}`}>Add transaction</Link></div>}
          <BillingView billing={r.billing} />
        </div>
      )}

      {editing && (
        <Modal title="Edit patient details" onClose={() => setEditing(false)} wide>
          <PatientForm
            initial={p}
            submitLabel="Save changes"
            onCancel={() => setEditing(false)}
            onSubmit={async (f) => {
              await patch(`/patients/${p.id}`, f);
              setEditing(false);
              toast('Details updated');
              reload();
            }}
          />
        </Modal>
      )}
      {booking && (
        <Modal title="Book appointment" onClose={() => setBooking(false)}>
          <BookAppointment patientId={p.id} onCancel={() => setBooking(false)} onDone={() => { setBooking(false); toast('Appointment booked'); reload(); }} />
        </Modal>
      )}
    </>
  );
}
