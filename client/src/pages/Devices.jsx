import { useState } from 'react';
import { del, get, post } from '../api.js';
import { useLoad } from '../hooks.js';
import { useSocketEvent } from '../socket.js';
import { fmtDateTime } from '../util.js';
import { useToast } from '../components/Toasts.jsx';
import { Empty, ErrorBox, Field, Loading, Modal } from '../components/ui.jsx';

function TokenView({ device, token }) {
  const host = window.location.host;
  const scheme = window.location.protocol === 'https:' ? 'wss' : 'ws';
  const snippet = `#define CARELINK_URL     "${scheme}://${host}/device"\n#define CARELINK_DEVICE  "${device.code}"\n#define CARELINK_TOKEN   "${token}"`;
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="alert alert-warn">Copy this token now. It is shown only once. If it is lost, generate a new one.</div>
      <Field label="Device token"><input readOnly value={token} onFocus={(e) => e.target.select()} /></Field>
      <Field label="Firmware settings"><textarea readOnly value={snippet} rows={4} style={{ fontFamily: 'monospace', fontSize: '0.82rem' }} onFocus={(e) => e.target.select()} /></Field>
      <p className="small muted">Simulator: <code>npm run sim -- --url {scheme}://{host}/device --id {device.code} --token {token}</code></p>
    </div>
  );
}

export default function Devices() {
  const toast = useToast();
  const { data, loading, error, reload, setData } = useLoad(() => get('/devices'), []);
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ code: '', name: '', station: '' });
  const [formError, setFormError] = useState('');
  const [issued, setIssued] = useState(null);
  useSocketEvent('device:status', (s) => setData((list) => (list || []).map((d) => (d.id === s.id ? { ...d, ...s } : d))));

  const create = async (e) => {
    e.preventDefault();
    try {
      const r = await post('/devices', f);
      setAdding(false);
      setF({ code: '', name: '', station: '' });
      setIssued(r);
      reload();
    } catch (err) {
      setFormError(err.message);
    }
  };
  const rotate = async (d) => {
    if (!window.confirm(`Generate a new token for ${d.name}? The device will disconnect until it is updated.`)) return;
    setIssued(await post(`/devices/${d.id}/token`));
  };
  const remove = async (d) => {
    if (!window.confirm(`Remove ${d.name}?`)) return;
    try {
      await del(`/devices/${d.id}`);
      reload();
    } catch (e) {
      toast('Could not remove device', e.message);
    }
  };

  return (
    <>
      <div className="page-head">
        <div><h1>Vitals devices</h1><p>Each ESP32-C6 monitor connects with its own code and secret token.</p></div>
        <button className="btn btn-primary" onClick={() => setAdding(true)}>Add device</button>
      </div>
      <div className="card">
        <ErrorBox error={error} />
        {loading ? <Loading /> : !data.length ? <Empty>No devices yet.</Empty> : (
          <div className="table-wrap"><table>
            <thead><tr><th>Device</th><th>Code</th><th>Status</th><th>Firmware</th><th>Last seen</th><th /></tr></thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.id}>
                  <td><strong>{d.name}</strong><div className="small muted">{d.station}</div></td>
                  <td><code>{d.code}</code></td>
                  <td><span className={`status-dot ${d.online ? (d.busy ? 'busy' : 'on') : ''}`} /> {d.online ? (d.busy ? 'Measuring' : 'Online') : 'Offline'}{d.battery != null && <div className="small muted">Battery {d.battery}%</div>}</td>
                  <td className="small">{d.firmware || '—'}</td>
                  <td className="small">{fmtDateTime(d.lastSeenAt)}</td>
                  <td><div className="row"><button className="btn btn-sm" onClick={() => rotate(d)}>New token</button><button className="btn btn-sm btn-ghost" onClick={() => remove(d)}>Remove</button></div></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>
      {adding && (
        <Modal title="Add device" onClose={() => setAdding(false)}>
          <form onSubmit={create}>
            <ErrorBox error={formError} />
            <div className="form-grid mt">
              <Field label="Device code" hint="e.g. STATION-2"><input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} required /></Field>
              <Field label="Name"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Vitals monitor 2" required /></Field>
              <Field label="Station" full><input value={f.station} onChange={(e) => setF({ ...f, station: e.target.value })} placeholder="Triage station 2" required /></Field>
            </div>
            <div className="form-actions"><button type="button" className="btn" onClick={() => setAdding(false)}>Cancel</button><button className="btn btn-primary">Create</button></div>
          </form>
        </Modal>
      )}
      {issued && <Modal title={`Token for ${issued.device.name}`} onClose={() => setIssued(null)}><TokenView device={issued.device} token={issued.token} /></Modal>}
    </>
  );
}
