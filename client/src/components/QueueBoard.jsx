import { useNavigate } from 'react-router-dom';
import { get, post } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useLoad } from '../hooks.js';
import { useSocketEvent } from '../socket.js';
import { age, minutesSince, sexShort } from '../util.js';
import { useToast } from './Toasts.jsx';
import { Empty, ErrorBox, Loading } from './ui.jsx';

function VitalsLine({ v }) {
  if (!v || !Object.keys(v).length) return <div className="q-vitals muted">No vitals yet</div>;
  return (
    <div className="q-vitals">
      {v.systolic != null && <span>BP {v.systolic}/{v.diastolic}</span>}
      {v.heart_rate != null && <span>HR {v.heart_rate}</span>}
      {v.spo2 != null && <span>SpO₂ {v.spo2}%</span>}
      {v.temperature != null && <span>T {v.temperature}°C</span>}
    </div>
  );
}

export default function QueueBoard({ compact }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const { data, loading, error, reload } = useLoad(() => get('/encounters/queue'), []);
  useSocketEvent('queue:update', reload);

  if (loading) return <Loading />;
  const list = data || [];
  const cols = [
    ['CHECKED_IN', 'At triage', 'badge-blue'],
    ['WAITING', 'Waiting room', 'badge-gold'],
    ['IN_CONSULTATION', 'With doctor', 'badge-green'],
  ];

  const act = async (fn, okTitle) => {
    try {
      await fn();
      if (okTitle) toast(okTitle);
      reload();
    } catch (e) {
      toast('Action failed', e.message);
    }
  };

  return (
    <>
      <ErrorBox error={error} />
      <div className="queue-cols">
        {cols.map(([status, label, cls]) => {
          const items = list.filter((e) => e.status === status);
          if (compact && status === 'CHECKED_IN' && user.role === 'DOCTOR') return null;
          return (
            <div className="queue-col" key={status}>
              <h3>{label} <span className={`badge ${cls}`}>{items.length}</span></h3>
              {items.length === 0 && <Empty>Nobody here</Empty>}
              {items.map((e) => (
                <div className="q-card" key={e.id}>
                  <div className="row between">
                    <strong>{e.firstName} {e.lastName}</strong>
                    {e.queueNumber && <span className="q-num">#{e.queueNumber}</span>}
                  </div>
                  <div className="small muted">
                    {e.hospitalNumber} · {sexShort(e.sex)}, {age(e.dateOfBirth)} yrs
                    {status === 'WAITING' && ` · waiting ${minutesSince(e.sentToWaitingAt)} min`}
                    {status === 'IN_CONSULTATION' && ` · ${e.doctorName}, ${e.doctorRoom || 'consulting room'}`}
                  </div>
                  {e.allergies && <div className="small" style={{ color: 'var(--red-700)' }}>Allergies: {e.allergies}</div>}
                  <VitalsLine v={e.vitals} />
                  <div className="row">
                    {status === 'CHECKED_IN' && user.role !== 'DOCTOR' && (
                      <>
                        <button className="btn btn-sm" onClick={() => navigate(`/vitals?hn=${encodeURIComponent(e.hospitalNumber)}`)}>Take vitals</button>
                        <button className="btn btn-sm btn-primary" onClick={() => act(() => post(`/encounters/${e.id}/waiting`), 'Sent to the waiting room')}>Send to waiting room</button>
                      </>
                    )}
                    {status === 'WAITING' && user.role === 'DOCTOR' && (
                      <button className="btn btn-sm btn-gold" onClick={() => act(async () => { await post(`/encounters/${e.id}/call`); navigate(`/encounters/${e.id}`); })}>
                        Call in
                      </button>
                    )}
                    {status === 'IN_CONSULTATION' && user.role === 'DOCTOR' && e.doctorId === user.id && (
                      <button className="btn btn-sm btn-primary" onClick={() => navigate(`/encounters/${e.id}`)}>Open consultation</button>
                    )}
                    {user.role !== 'PATIENT' && (
                      <button className="btn btn-sm btn-ghost" onClick={() => navigate(`/patients/${e.patientId}`)}>Record</button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </>
  );
}
