import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { get } from '../api.js';
import { useLoad } from '../hooks.js';
import { useSocketEvent } from '../socket.js';
import { fmtDate, fmtDateTime, naira } from '../util.js';
import VitalsChart from '../components/VitalsChart.jsx';
import { enablePush, pushGranted } from '../components/NotificationBell.jsx';
import { useToast } from '../components/Toasts.jsx';
import { Empty, ErrorBox, Loading, PatientBanner, StatusBadge, VitalsGrid } from '../components/ui.jsx';
import { AppointmentTable, BillingView, LabTable, PrescriptionTable } from './PatientRecord.jsx';

function TodayVisit({ visit }) {
  if (!visit) return null;
  if (visit.status === 'IN_CONSULTATION') {
    return (
      <div className="callin">
        <div style={{ fontSize: '2.2rem' }}>🩺</div>
        <div>
          <h2>The doctor is ready to see you</h2>
          <p>{visit.doctorName} is waiting for you in <strong>{visit.doctorRoom || 'the consulting room'}</strong>.</p>
        </div>
      </div>
    );
  }
  if (visit.status === 'WAITING') {
    return (
      <div className="card" style={{ borderLeft: '4px solid var(--gold-500)', borderRadius: 0 }}>
        <div className="row between">
          <div>
            <h2>You are in the waiting room</h2>
            <p className="muted">{visit.ahead === 0 ? 'You are next.' : `${visit.ahead} ${visit.ahead === 1 ? 'person is' : 'people are'} ahead of you.`} We will notify you when the doctor is ready.</p>
          </div>
          <div className="center"><div className="small muted">Queue no.</div><div className="q-num" style={{ fontSize: '2.4rem' }}>{visit.queueNumber}</div></div>
        </div>
      </div>
    );
  }
  return <div className="alert alert-info">You are checked in. A nurse will take your vital signs shortly.</div>;
}

function PortalHome() {
  const toast = useToast();
  const { data, loading, error, reload } = useLoad(() => get('/portal/summary'), []);
  const [pushOn, setPushOn] = useState(pushGranted());
  useSocketEvent('notification', reload);
  useSocketEvent('queue:callin', reload);

  if (loading) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const owing = data.balanceKobo < 0;

  const turnOn = async () => {
    try {
      await enablePush();
      setPushOn(true);
      toast('Notifications on', 'We will alert your phone when the doctor calls you.');
    } catch (e) {
      toast('Could not turn on notifications', e.message, 9000);
    }
  };

  return (
    <div className="stack">
      <div className="card"><PatientBanner patient={data.patient} large /></div>
      <TodayVisit visit={data.todayVisit} />
      {!pushOn && (
        <div className="alert alert-info row between">
          <span>Turn on notifications so your phone alerts you when the doctor is ready, even if this app is closed.</span>
          <button className="btn btn-sm btn-primary" onClick={turnOn}>Turn on</button>
        </div>
      )}
      <div className="grid grid-3">
        <Link to="/portal/appointments" className="card stat accent" style={{ color: 'inherit', textDecoration: 'none' }}>
          <div className="label">Next appointment</div>
          <div className="value" style={{ fontSize: '1.15rem' }}>{data.nextAppointment ? fmtDateTime(data.nextAppointment.scheduledAt) : 'None booked'}</div>
          {data.nextAppointment && <div className="hint">{data.nextAppointment.reason}{data.nextAppointment.doctorName ? ` · ${data.nextAppointment.doctorName}` : ''}</div>}
        </Link>
        <Link to="/portal/billing" className="card stat" style={{ color: 'inherit', textDecoration: 'none' }}>
          <div className="label">{owing ? 'Amount you owe' : 'Account credit'}</div>
          <div className={`value balance ${owing ? 'owing' : 'credit'}`}>{naira(data.balanceKobo)}</div>
        </Link>
        <Link to="/portal/prescriptions" className="card stat" style={{ color: 'inherit', textDecoration: 'none' }}>
          <div className="label">Active prescriptions</div>
          <div className="value">{data.activePrescriptions}</div>
          <div className="hint">{data.pendingLabs ? `${data.pendingLabs} lab test(s) pending` : 'No pending lab tests'}</div>
        </Link>
      </div>
      <div className="card">
        <div className="card-head"><h2>Your latest vital signs</h2><Link to="/portal/vitals" className="small">See trends</Link></div>
        <VitalsGrid values={data.latestVitals} />
      </div>
    </div>
  );
}

function Visits() {
  const { data, loading } = useLoad(() => get('/portal/visits'), []);
  if (loading) return <Loading />;
  if (!data.length) return <Empty>No visits yet.</Empty>;
  return (
    <div className="card">
      {data.map((v) => (
        <div key={v.id} style={{ borderBottom: '1px solid var(--line)', padding: '12px 0' }}>
          <div className="row between">
            <strong>{fmtDate(v.checkedInAt)}</strong>
            <StatusBadge status={v.status} />
          </div>
          {v.doctorName && <div className="small muted">Seen by {v.doctorName}</div>}
          {v.summary.map((s, i) => (
            <div key={i} className="mt small">
              {s.assessment && <p><strong>Diagnosis:</strong> {s.assessment}</p>}
              {s.plan && <p><strong>Plan:</strong> {s.plan}</p>}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function Simple({ path, render }) {
  const { data, loading, error } = useLoad(() => get(path), [path]);
  if (loading) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  return render(data);
}

const SECTIONS = {
  visits: ['My visits', () => <Visits />],
  vitals: ['My vital signs', () => <Simple path="/portal/vitals" render={(d) => <div className="card"><VitalsChart observations={d} /></div>} />],
  prescriptions: ['My prescriptions', () => <Simple path="/portal/prescriptions" render={(d) => <div className="card"><PrescriptionTable items={d} /></div>} />],
  labs: ['My lab results', () => <Simple path="/portal/labs" render={(d) => <div className="card"><LabTable items={d} /></div>} />],
  appointments: ['My appointments', () => <Simple path="/portal/appointments" render={(d) => <div className="card"><AppointmentTable items={d} /></div>} />],
  billing: ['My account', () => <Simple path="/portal/billing" render={(d) => <div className="card"><BillingView billing={d} /><p className="small muted mt">To pay, visit the accounts desk. Online payment is not part of this prototype.</p></div>} />],
};

export default function Portal({ section: forced }) {
  const params = useParams();
  const section = forced || params.section;
  if (section === 'home') return <PortalHome />;
  const entry = SECTIONS[section];
  if (!entry) return <div className="card">Page not found.</div>;
  const [title, render] = entry;
  return (
    <>
      <div className="page-head"><div><h1>{title}</h1></div></div>
      {render()}
    </>
  );
}
