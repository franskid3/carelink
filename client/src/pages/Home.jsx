import { Link } from 'react-router-dom';
import { get } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useLoad } from '../hooks.js';
import { useSocketEvent } from '../socket.js';
import { fmtDateTime } from '../util.js';
import QueueBoard from '../components/QueueBoard.jsx';
import { Empty, Loading } from '../components/ui.jsx';
import Portal from './Portal.jsx';

function Stat({ label, value, hint, to, accent }) {
  const body = (
    <div className={`card stat${accent ? ' accent' : ''}`}>
      <div className="label">{label}</div>
      <div className="value">{value ?? '–'}</div>
      {hint && <div className="hint">{hint}</div>}
    </div>
  );
  return to ? <Link to={to} style={{ textDecoration: 'none', color: 'inherit' }}>{body}</Link> : body;
}

export function DeviceList() {
  const { data, setData } = useLoad(() => get('/devices/status'), []);
  useSocketEvent('device:status', (s) => setData((list) => (list || []).map((d) => (d.id === s.id ? { ...d, ...s } : d))));
  if (!data) return <Loading />;
  if (!data.length) return <Empty>No devices registered yet.</Empty>;
  return (
    <table>
      <tbody>
        {data.map((d) => (
          <tr key={d.id}>
            <td><span className={`status-dot ${d.online ? (d.busy ? 'busy' : 'on') : ''}`} /> <strong>{d.name}</strong><div className="small muted">{d.station}</div></td>
            <td className="small">{d.online ? (d.busy ? 'Measuring' : 'Ready') : 'Offline'}</td>
            <td className="small muted">{d.battery != null ? `Battery ${d.battery}%` : ''}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function AdminHome() {
  const { data: s } = useLoad(() => get('/admin/stats'), []);
  return (
    <>
      <div className="page-head"><div><h1>Administration</h1><p>Clinic activity today</p></div></div>
      <div className="grid grid-4 mb">
        <Stat label="Visits today" value={s?.visitsToday} accent />
        <Stat label="In waiting room" value={s?.waiting} to="/queue" />
        <Stat label="Device readings today" value={s?.deviceReadingsToday} />
        <Stat label="Devices online" value={s ? `${s.devicesOnline}/${s.devices}` : null} to="/admin/devices" />
        <Stat label="Patients registered" value={s?.patients} to="/patients" />
        <Stat label="Active staff" value={s?.staff} to="/admin/users" />
        <Stat label="Awaiting approval" value={s?.pendingStaff} to="/admin/users" accent={s?.pendingStaff > 0} />
        <Stat label="Pending lab tests" value={s?.pendingLabs} to="/labs" />
      </div>
      <div className="card"><div className="card-head"><h2>Vitals devices</h2></div><DeviceList /></div>
    </>
  );
}

function NurseHome() {
  const { user } = useAuth();
  return (
    <>
      <div className="page-head">
        <div><h1>Good day, {user.fullName.replace(/^Nurse\s+/, '')}</h1><p>Triage station</p></div>
        <Link to="/vitals" className="btn btn-primary btn-lg">Take vitals</Link>
      </div>
      <div className="card mb"><div className="card-head"><h2>Devices</h2></div><DeviceList /></div>
      <QueueBoard />
    </>
  );
}

function DoctorHome() {
  const { user } = useAuth();
  const { data: appts } = useLoad(() => get('/appointments?mine=1'), []);
  return (
    <>
      <div className="page-head">
        <div><h1>Welcome, {user.fullName}</h1><p>{user.room || 'Set your consulting room with the administrator'}</p></div>
        <Link to="/queue" className="btn btn-primary">Open waiting room</Link>
      </div>
      <QueueBoard compact />
      <div className="card mt">
        <div className="card-head"><h2>My upcoming appointments</h2></div>
        {!appts ? <Loading /> : appts.length === 0 ? <Empty>No upcoming appointments.</Empty> : (
          <div className="table-wrap"><table>
            <thead><tr><th>When</th><th>Patient</th><th>Reason</th></tr></thead>
            <tbody>
              {appts.map((a) => (
                <tr key={a.id}><td>{fmtDateTime(a.scheduledAt)}</td><td><Link to={`/patients/${a.patientId}`}>{a.firstName} {a.lastName}</Link><div className="small muted">{a.hospitalNumber}</div></td><td>{a.reason}</td></tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>
    </>
  );
}

export default function Home() {
  const { user } = useAuth();
  if (user.role === 'ADMIN') return <AdminHome />;
  if (user.role === 'NURSE') return <NurseHome />;
  if (user.role === 'DOCTOR') return <DoctorHome />;
  return <Portal section="home" />;
}
