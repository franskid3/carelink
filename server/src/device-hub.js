// WebSocket hub for ESP32-C6 vitals monitors.
// Protocol: see docs/DEVICE_PROTOCOL.md. All messages are JSON with "v" and "type".
import crypto from 'crypto';
import { WebSocketServer } from 'ws';
import { one, q } from './db/index.js';
import { emitTo, STAFF_ROOMS } from './realtime.js';
import { DEVICE_CODES, cleanValues, evaluateVitals } from './vitals-rules.js';
import { HttpError } from './errors.js';

export const PROTOCOL_VERSION = 1;
const SESSION_TIMEOUT_MS = 8 * 60 * 1000; // armpit temperature can take several minutes
const HEARTBEAT_MS = 25 * 1000;

/** deviceId -> live connection entry */
const live = new Map();

export const hashToken = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');

function tokenMatches(token, hash) {
  const a = Buffer.from(hashToken(token), 'hex');
  const b = Buffer.from(String(hash), 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

export function deviceStatus(deviceId) {
  const e = live.get(deviceId);
  if (!e) return { online: false, busy: false };
  return {
    online: true,
    busy: Boolean(e.sessionId),
    battery: e.battery ?? null,
    charging: Boolean(e.charging),
    firmware: e.firmware ?? null,
    state: e.state ?? 'idle',
  };
}

function broadcastStatus(device) {
  emitTo(STAFF_ROOMS, 'device:status', { id: device.id, ...deviceStatus(device.id) });
}

function send(entry, msg) {
  if (entry.ws.readyState === 1) entry.ws.send(JSON.stringify({ v: PROTOCOL_VERSION, ...msg }));
}

const SESSION_SELECT = `
  SELECT s.*, p.first_name, p.last_name, p.hospital_number, d.code AS device_code, d.name AS device_name
  FROM vitals_sessions s
  JOIN patients p ON p.id = s.patient_id
  JOIN devices d ON d.id = s.device_id
  WHERE s.id = $1`;

export const getSession = (id) => one(SESSION_SELECT, [id]);

async function publishSession(id) {
  const s = await getSession(id);
  if (s) emitTo(`session:${id}`, 'vitals:session', s);
  return s;
}

function release(entry) {
  clearTimeout(entry.timer);
  entry.timer = null;
  entry.sessionId = null;
  entry.phase = null;
}

async function endSession(entry, sessionId, status, error) {
  if (entry && entry.sessionId === sessionId) release(entry);
  await q(
    `UPDATE vitals_sessions SET status = $2, error = $3, updated_at = now() WHERE id = $1 AND status = 'RUNNING'`,
    [sessionId, status, error],
  );
  await publishSession(sessionId);
  if (entry) broadcastStatus(entry.device);
}

export function initDeviceHub(server) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });

  server.on('upgrade', async (req, socket, head) => {
    let pathname;
    try {
      pathname = new URL(req.url, 'http://localhost').pathname;
    } catch {
      return;
    }
    if (pathname !== '/device') return; // socket.io handles its own upgrades

    const code = req.headers['x-device-id'];
    const token = req.headers['x-device-token'];
    const device = code && token
      ? await one('SELECT * FROM devices WHERE code = $1', [String(code).toUpperCase()]).catch(() => null)
      : null;
    if (!device || !tokenMatches(token, device.tokenHash)) {
      socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => onConnect(ws, device));
  });

  setInterval(() => {
    for (const e of live.values()) {
      if (!e.alive) {
        e.ws.terminate();
        continue;
      }
      e.alive = false;
      try {
        e.ws.ping();
      } catch {
        /* ignore */
      }
    }
  }, HEARTBEAT_MS);
}

async function onConnect(ws, device) {
  const old = live.get(device.id);
  if (old) {
    if (old.sessionId) await endSession(old, old.sessionId, 'ERROR', 'Device reconnected during the measurement');
    old.ws.terminate();
  }
  const entry = { ws, device, sessionId: null, alive: true, timer: null };
  live.set(device.id, entry);

  ws.on('pong', () => {
    entry.alive = true;
  });
  ws.on('message', (data) => {
    entry.alive = true;
    let msg;
    try {
      msg = JSON.parse(data.toString());
    } catch {
      send(entry, { type: 'error', message: 'Invalid JSON' });
      return;
    }
    handleMessage(entry, msg).catch((err) => console.error('device message error', err));
  });
  ws.on('close', () => {
    if (live.get(device.id) !== entry) return;
    live.delete(device.id);
    if (entry.sessionId) endSession(entry, entry.sessionId, 'ERROR', 'Device disconnected during the measurement');
    broadcastStatus(device);
  });

  await q('UPDATE devices SET last_seen_at = now() WHERE id = $1', [device.id]).catch(() => {});
  send(entry, { type: 'welcome', device: device.code, station: device.station, serverTime: new Date().toISOString() });
  broadcastStatus(device);
}

async function handleMessage(entry, msg) {
  const { device } = entry;
  switch (msg.type) {
    case 'hello':
    case 'status': {
      entry.battery = num(msg.battery);
      entry.charging = Boolean(msg.charging);
      if (msg.firmware) entry.firmware = String(msg.firmware).slice(0, 40);
      if (msg.state) entry.state = String(msg.state).slice(0, 20);
      await q('UPDATE devices SET last_seen_at = now(), firmware = COALESCE($2, firmware) WHERE id = $1', [
        device.id,
        entry.firmware ?? null,
      ]);
      broadcastStatus(device);
      return;
    }
    case 'progress': {
      if (!msg.session || msg.session !== entry.sessionId) return;
      const p = {
        session: msg.session,
        phase: String(msg.phase || ''),
        message: msg.message ? String(msg.message).slice(0, 120) : null,
        pressure: num(msg.pressure),
        heart_rate: num(msg.heart_rate),
        spo2: num(msg.spo2),
        temperature: num(msg.temperature),
        percent: num(msg.percent),
      };
      if (p.phase && p.phase !== entry.phase) {
        entry.phase = p.phase;
        await q('UPDATE vitals_sessions SET phase = $2, updated_at = now() WHERE id = $1', [msg.session, p.phase]);
      }
      emitTo(`session:${msg.session}`, 'vitals:progress', p);
      return;
    }
    case 'result': {
      if (!msg.session || msg.session !== entry.sessionId) return;
      const values = cleanValues(msg.values, DEVICE_CODES);
      const quality = msg.quality && typeof msg.quality === 'object' ? msg.quality : {};
      const review = evaluateVitals(values, quality);
      if (!Object.keys(values).length) review.errors.push('The device returned no readings. Retake the measurement.');
      release(entry);
      await q(
        `UPDATE vitals_sessions SET status = 'DRAFT_READY', phase = 'done', draft = $2, updated_at = now()
         WHERE id = $1 AND status = 'RUNNING'`,
        [msg.session, { values, quality, ...review }],
      );
      await publishSession(msg.session);
      broadcastStatus(device);
      return;
    }
    case 'error':
      if (msg.session && msg.session === entry.sessionId) {
        await endSession(entry, msg.session, 'ERROR', String(msg.message || msg.code || 'Device error').slice(0, 200));
      }
      return;
    case 'aborted':
      if (msg.session && msg.session === entry.sessionId) {
        const reasons = { button: 'Stopped with the device STOP button', overpressure: 'Stopped: cuff pressure limit reached', server: 'Stopped by nurse' };
        await endSession(entry, msg.session, 'ABORTED', reasons[msg.reason] || 'Measurement stopped');
      }
      return;
    case 'pong':
      return;
    default:
      send(entry, { type: 'error', message: `Unknown message type: ${msg.type}` });
  }
}

export function startDeviceSession(deviceId, session, patient) {
  const entry = live.get(deviceId);
  if (!entry) throw new HttpError(409, 'The device is offline. Check that it is powered on and connected to Wi-Fi.');
  if (entry.sessionId) throw new HttpError(409, 'The device is busy with another measurement.');
  entry.sessionId = session.id;
  entry.phase = 'starting';
  entry.timer = setTimeout(() => endSession(entry, session.id, 'ERROR', 'The measurement timed out'), SESSION_TIMEOUT_MS);
  send(entry, {
    type: 'start',
    session: session.id,
    patient: {
      initials: `${patient.firstName[0] ?? ''}${patient.lastName[0] ?? ''}`.toUpperCase(),
      hospitalNumber: patient.hospitalNumber,
    },
    steps: ['spo2', 'bp', 'temp'],
  });
  broadcastStatus(entry.device);
}

export async function abortDeviceSession(deviceId, sessionId) {
  const entry = live.get(deviceId);
  if (entry && entry.sessionId === sessionId) send(entry, { type: 'abort', session: sessionId });
  await endSession(entry?.sessionId === sessionId ? entry : null, sessionId, 'ABORTED', 'Stopped by nurse');
}

export function disconnectDevice(deviceId) {
  const entry = live.get(deviceId);
  if (entry) entry.ws.close(4001, 'Token changed');
}
