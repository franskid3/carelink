import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { get, post } from '../api.js';
import { useLoad } from '../hooks.js';
import { getSocket, useSocketEvent } from '../socket.js';
import { useToast } from '../components/Toasts.jsx';
import { ErrorBox, Field, PatientBanner, VitalsGrid } from '../components/ui.jsx';
import { VITALS, computeBmi } from '../vitals.js';

const STEPS = [
  ['spo2', 'SpO₂ and pulse', ['spo2']],
  ['bp', 'Blood pressure', ['release', 'inflate', 'deflate', 'dump']],
  ['temp', 'Temperature', ['temp']],
];
const stepIndex = (phase) => (phase === 'done' ? 3 : STEPS.findIndex(([, , phases]) => phases.includes(phase)));

function DevicePicker({ devices, deviceId, setDeviceId, disabled }) {
  const d = devices.find((x) => x.id === deviceId);
  return (
    <div className="card">
      <div className="card-head"><h2>1. Station device</h2></div>
      <div className="row">
        <select value={deviceId || ''} onChange={(e) => setDeviceId(e.target.value)} disabled={disabled} style={{ maxWidth: 360 }}>
          <option value="">Choose the device at this station…</option>
          {devices.map((x) => (
            <option key={x.id} value={x.id}>{x.name} — {x.station}{x.online ? '' : ' (offline)'}</option>
          ))}
        </select>
        {d && (
          <span className="row small">
            <span className={`status-dot ${d.online ? (d.busy ? 'busy' : 'on') : ''}`} />
            {d.online ? (d.busy ? 'Measuring' : 'Ready') : 'Offline'}
            {d.battery != null && <span className="muted">· Battery {d.battery}%{d.charging ? ' (charging)' : ''}</span>}
          </span>
        )}
      </div>
      {d && !d.online && (
        <p className="small muted mt">Turn the device on and make sure it is connected to the Wi-Fi hotspot. It will show as Ready here when it connects.</p>
      )}
    </div>
  );
}

function ManualEntry({ encounter, onSaved }) {
  const [v, setV] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const bmi = computeBmi(v.height, v.weight);
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await post(`/encounters/${encounter.id}/vitals`, { values: v });
      toast('Vitals saved', r.warnings?.length ? r.warnings.join(' ') : 'Recorded manually.');
      onSaved(r.values);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="stack" style={{ gap: 12 }}>
      <ErrorBox error={error} />
      <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))' }}>
        {['systolic', 'diastolic', 'heart_rate', 'spo2', 'temperature', 'resp_rate', 'height', 'weight'].map((c) => (
          <Field key={c} label={`${VITALS[c].label} (${VITALS[c].unit})`}>
            <input type="number" step="any" inputMode="decimal" value={v[c] ?? ''} onChange={(e) => setV({ ...v, [c]: e.target.value })} />
          </Field>
        ))}
      </div>
      {bmi && <p className="small">BMI: <strong>{bmi}</strong> kg/m²</p>}
      <div className="form-actions"><button className="btn btn-primary" onClick={save} disabled={busy}>Save manual vitals</button></div>
    </div>
  );
}

export default function VitalsStation() {
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { data: devicesData, setData: setDevices } = useLoad(() => get('/devices/status'), []);
  const devices = devicesData || [];
  const [deviceId, setDeviceIdState] = useState(() => localStorage.getItem('station-device') || '');
  const setDeviceId = (id) => {
    setDeviceIdState(id);
    try { localStorage.setItem('station-device', id); } catch { /* private mode */ }
  };
  const device = devices.find((d) => d.id === deviceId);

  const [hn, setHn] = useState(params.get('hn') || '');
  const [lookup, setLookup] = useState(null);
  const [encounter, setEncounter] = useState(null);
  const [session, setSession] = useState(null);
  const [live, setLive] = useState({});
  const [manual, setManual] = useState({ resp_rate: '', height: '', weight: '' });
  const [manualMode, setManualMode] = useState(false);
  const [savedValues, setSavedValues] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useSocketEvent('device:status', (s) => setDevices((list) => (list || []).map((d) => (d.id === s.id ? { ...d, ...s } : d))));
  useSocketEvent('vitals:progress', (p) => {
    if (p.session !== session?.id) return;
    setLive((l) => ({ ...l, ...Object.fromEntries(Object.entries(p).filter(([, v]) => v != null)) }));
  });
  useSocketEvent('vitals:session', (s) => {
    if (s.id === session?.id) setSession(s);
  });

  // Join the session room, and rejoin after a reconnect. Poll as a fallback while running.
  useEffect(() => {
    if (!session?.id) return;
    const sock = getSocket();
    const watch = () => sock.emit('session:watch', session.id);
    watch();
    sock.on('connect', watch);
    return () => {
      sock.off('connect', watch);
      sock.emit('session:unwatch', session.id);
    };
  }, [session?.id]);
  useEffect(() => {
    if (session?.status !== 'RUNNING') return;
    const t = setInterval(() => get(`/vitals/sessions/${session.id}`).then((s) => s.status !== 'RUNNING' && setSession(s)).catch(() => {}), 5000);
    return () => clearInterval(t);
  }, [session?.id, session?.status]);

  const run = async (fn) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setLookup(null);
    setEncounter(null);
    setSession(null);
    setLive({});
    setManual({ resp_rate: '', height: '', weight: '' });
    setManualMode(false);
    setSavedValues(null);
    setHn('');
    setError('');
  };

  const find = (value = hn) =>
    run(async () => {
      const v = value.trim();
      if (!v) return;
      setEncounter(null);
      setSession(null);
      setSavedValues(null);
      setLookup(await get(`/patients/by-number/${encodeURIComponent(v)}`));
    });

  useEffect(() => {
    if (params.get('hn')) find(params.get('hn'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const confirm = () => run(async () => setEncounter(await post('/encounters', { patientId: lookup.patient.id })));
  const start = () =>
    run(async () => {
      setLive({});
      setSession(await post('/vitals/sessions', { deviceId, encounterId: encounter.id }));
    });
  const stop = () => run(async () => setSession(await post(`/vitals/sessions/${session.id}/abort`)));
  const retake = () =>
    run(async () => {
      if (['DRAFT_READY', 'ERROR', 'ABORTED'].includes(session.status)) await post(`/vitals/sessions/${session.id}/discard`);
      setLive({});
      setSession(await post('/vitals/sessions', { deviceId, encounterId: encounter.id }));
    });
  const save = () =>
    run(async () => {
      const s = await post(`/vitals/sessions/${session.id}/save`, { manual });
      setSession(s);
      const bmi = computeBmi(manual.height, manual.weight);
      setSavedValues({ ...s.draft.values, ...Object.fromEntries(Object.entries(manual).filter(([, v]) => v !== '').map(([k, v]) => [k, Number(v)])), ...(bmi ? { bmi } : {}) });
      toast('Vitals saved', `Recorded for ${lookup.patient.firstName} ${lookup.patient.lastName}.`);
    });
  const sendToWaiting = () =>
    run(async () => {
      const e = await post(`/encounters/${encounter.id}/waiting`);
      toast('Sent to the waiting room', `Queue number ${e.queueNumber}.`);
      reset();
    });

  const running = session?.status === 'RUNNING';
  const phase = running ? live.phase || session?.phase : session?.phase;
  const idx = stepIndex(phase);
  const draft = session?.draft;
  const bmi = computeBmi(manual.height, manual.weight);
  const done = session?.status === 'SAVED' || savedValues;

  return (
    <>
      <div className="page-head">
        <div><h1>Take vitals</h1><p>Measure with the station device, review, then save to the patient's record.</p></div>
        {lookup && <button className="btn" onClick={reset}>Next patient</button>}
      </div>
      <div className="stack">
        <DevicePicker devices={devices} deviceId={deviceId} setDeviceId={setDeviceId} disabled={running} />

        <div className="card">
          <div className="card-head"><h2>2. Patient</h2></div>
          <form className="row" onSubmit={(e) => { e.preventDefault(); find(); }}>
            <input value={hn} onChange={(e) => setHn(e.target.value)} placeholder="Hospital number, e.g. FUL-2026-00001" style={{ maxWidth: 320 }} disabled={running} />
            <button className="btn" disabled={busy || running}>Find</button>
          </form>
          {lookup && (
            <div className="mt">
              <PatientBanner patient={lookup.patient} />
              {!encounter && (
                <div className="row mt">
                  <button className="btn btn-primary" onClick={confirm} disabled={busy}>
                    {lookup.openEncounter ? "Confirm patient and continue today's visit" : 'Confirm patient and check in'}
                  </button>
                  <span className="small muted">Confirm the name and date of birth with the patient before continuing.</span>
                </div>
              )}
              {encounter && <p className="small mt"><span className="badge badge-green">Checked in</span> Visit started {new Date(encounter.checkedInAt).toLocaleTimeString()}</p>}
            </div>
          )}
        </div>

        <ErrorBox error={error} />

        {encounter && !done && (
          <div className="card">
            <div className="card-head">
              <h2>3. Measurement</h2>
              {!session && <button className="btn btn-ghost btn-sm" onClick={() => setManualMode((m) => !m)}>{manualMode ? 'Use the device' : 'Device unavailable? Enter manually'}</button>}
            </div>

            {manualMode && !session && <ManualEntry encounter={encounter} onSaved={(v) => setSavedValues(v)} />}

            {!manualMode && !session && (
              <div className="grid grid-2">
                <div>
                  <p className="small" style={{ fontWeight: 600, marginBottom: 6 }}>Before you start</p>
                  <ol className="checklist">
                    <li>Temperature probe in the armpit, arm held closed</li>
                    <li>Cuff on the upper arm, at heart level</li>
                    <li>Finger sensor on the <strong>other</strong> hand</li>
                    <li>Patient seated, still and not talking</li>
                  </ol>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <button className="btn btn-primary btn-lg" onClick={start} disabled={busy || !device?.online || device?.busy}>
                    Start measurement
                  </button>
                </div>
              </div>
            )}

            {session && (running || ['ERROR', 'ABORTED'].includes(session.status)) && (
              <>
                <div className="steps">
                  {STEPS.map(([key, label], i) => (
                    <div key={key} className={`step${i < idx ? ' done' : i === idx && running ? ' active' : ''}`}>{i < idx ? '✓ ' : ''}{label}</div>
                  ))}
                </div>
                {running && (
                  <>
                    <div className="progress mb"><div style={{ width: `${live.percent ?? 2}%` }} /></div>
                    <p className="mb"><strong>{live.message || 'Starting…'}</strong></p>
                    <div className="grid grid-3">
                      <div className="card stat">
                        <div className="label">Cuff pressure</div>
                        <div className="gauge"><span className="num">{['release', 'inflate', 'deflate', 'dump'].includes(phase) ? Math.round(live.pressure ?? 0) : '–'}</span><span className="muted">mmHg</span></div>
                        <div className="pressure-bar"><div style={{ width: `${Math.min(100, ((live.pressure ?? 0) / 200) * 100)}%` }} /></div>
                      </div>
                      <div className="card stat">
                        <div className="label">SpO₂ / pulse</div>
                        <div className="gauge"><span className="num" style={{ fontSize: '2.2rem' }}>{live.spo2 ?? '–'}<small className="muted">%</small></span><span className="muted">{live.heart_rate ? `${live.heart_rate} /min` : ''}</span></div>
                      </div>
                      <div className="card stat">
                        <div className="label">Temperature</div>
                        <div className="gauge"><span className="num" style={{ fontSize: '2.2rem' }}>{live.temperature ?? '–'}</span><span className="muted">°C</span></div>
                      </div>
                    </div>
                    <div className="form-actions"><button className="btn btn-danger" onClick={stop} disabled={busy}>Stop and release cuff</button></div>
                  </>
                )}
                {!running && (
                  <>
                    <div className="alert alert-error">{session.status === 'ABORTED' ? 'Measurement stopped.' : 'Measurement failed.'} {session.error}</div>
                    <div className="form-actions"><button className="btn btn-primary" onClick={retake} disabled={busy || !device?.online}>Try again</button></div>
                  </>
                )}
              </>
            )}

            {session?.status === 'DRAFT_READY' && draft && (
              <div className="stack">
                <VitalsGrid values={draft.values} />
                {draft.errors?.length > 0 && (
                  <div className="alert alert-error"><strong>This reading cannot be saved.</strong><ul>{draft.errors.map((e) => <li key={e}>{e}</li>)}</ul></div>
                )}
                {draft.warnings?.length > 0 && (
                  <div className="alert alert-warn"><strong>Please confirm before saving:</strong><ul>{draft.warnings.map((e) => <li key={e}>{e}</li>)}</ul></div>
                )}
                <div>
                  <p className="small" style={{ fontWeight: 600, marginBottom: 8 }}>Add manual measurements (optional)</p>
                  <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))' }}>
                    <Field label="Respiratory rate (/min)"><input type="number" inputMode="numeric" value={manual.resp_rate} onChange={(e) => setManual({ ...manual, resp_rate: e.target.value })} /></Field>
                    <Field label="Height (cm)"><input type="number" step="any" inputMode="decimal" value={manual.height} onChange={(e) => setManual({ ...manual, height: e.target.value })} /></Field>
                    <Field label="Weight (kg)"><input type="number" step="any" inputMode="decimal" value={manual.weight} onChange={(e) => setManual({ ...manual, weight: e.target.value })} /></Field>
                    <Field label="BMI"><input value={bmi ?? ''} readOnly placeholder="Calculated" /></Field>
                  </div>
                </div>
                <div className="form-actions">
                  <button className="btn" onClick={retake} disabled={busy || !device?.online}>Retake</button>
                  <button className="btn btn-primary btn-lg" onClick={save} disabled={busy || draft.errors?.length > 0}>
                    {draft.warnings?.length ? 'Confirm and save' : 'Save to record'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {encounter && done && (
          <div className="card">
            <div className="card-head"><h2>Saved</h2><span className="badge badge-green">Recorded</span></div>
            {savedValues && <VitalsGrid values={savedValues} />}
            <div className="form-actions">
              <button className="btn" onClick={() => navigate(`/patients/${lookup.patient.id}`)}>Open record</button>
              <button className="btn btn-primary btn-lg" onClick={sendToWaiting} disabled={busy}>Send to waiting room</button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
