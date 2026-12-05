// Simulates an ESP32-C6 vitals monitor so the app can be demonstrated without hardware.
//
// Usage:
//   node scripts/device-sim.js --url wss://your-app.onrender.com/device --id STATION-1 --token <device token>
//   node scripts/device-sim.js            (defaults to ws://localhost:4000/device, STATION-1, demo token)
//   add --bad to make about one in three measurements come back with an error (to demo Retake)
//   add --fast for a quicker measurement (about 10 s instead of about 45 s)
import WebSocket from 'ws';

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const URL_ = arg('url', 'ws://localhost:4000/device');
const ID = arg('id', 'STATION-1');
const TOKEN = arg('token', process.env.DEMO_DEVICE_TOKEN || 'demo-station-1-token');
const BAD = args.includes('--bad');
const SPEED = args.includes('--fast') ? 0.25 : 1;

const rnd = (a, b) => a + Math.random() * (b - a);
const round = (v, d = 0) => Math.round(v * 10 ** d) / 10 ** d;

let ws;
let current = null; // { session, aborted }
let battery = 92;

function send(msg) {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ v: 1, ...msg }));
}

function sleep(ms, run) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms * SPEED);
    if (run) run.cancel = () => { clearTimeout(t); reject(new Error('aborted')); };
  });
}

async function measure(session) {
  const run = { session, aborted: false };
  current = run;
  const progress = (phase, extra = {}) => send({ type: 'progress', session, phase, ...extra });
  const truth = { sys: round(rnd(108, 138)), dia: round(rnd(68, 88)), hr: round(rnd(64, 92)), spo2: round(rnd(96, 99)), temp: round(rnd(36.4, 37.3), 1) };
  try {
    send({ type: 'status', state: 'measuring', battery, charging: false });

    // 1. SpO2 + heart rate (finger sensor on the opposite arm)
    for (let i = 1; i <= 8; i++) {
      progress('spo2', { message: i < 3 ? 'Finding pulse signal…' : 'Reading SpO₂ and pulse', spo2: i < 3 ? null : truth.spo2 + round(rnd(-1, 1)), heart_rate: i < 3 ? null : truth.hr + round(rnd(-3, 3)), percent: Math.round((i / 8) * 25) });
      await sleep(1000, run);
    }

    // 2. Blood pressure: release, inflate, slow deflation through the bleed hole, dump
    progress('release', { message: 'Releasing residual air', pressure: 0, percent: 27 });
    await sleep(1000, run);
    for (let p = 0; p <= 170; p += 10) {
      progress('inflate', { message: 'Inflating cuff', pressure: p, percent: 27 + Math.round((p / 170) * 15) });
      await sleep(350, run);
    }
    for (let p = 170; p >= 40; p -= 4) {
      const pulse = p < truth.sys + 10 && p > truth.dia - 10 ? Math.sin(Date.now() / 150) * 1.5 : 0;
      progress('deflate', { message: 'Measuring blood pressure. Keep the arm still.', pressure: round(p + pulse, 1), percent: 42 + Math.round(((170 - p) / 130) * 33) });
      await sleep(450, run);
    }
    progress('dump', { message: 'Releasing cuff', pressure: 0, percent: 76 });
    await sleep(1000, run);

    // 3. Armpit temperature (settling)
    let t = 34.2;
    for (let i = 1; i <= 6; i++) {
      t = round(t + (truth.temp - t) * 0.55, 1);
      progress('temp', { message: i < 6 ? 'Waiting for temperature to settle' : 'Temperature settled', temperature: t, percent: 76 + i * 4 });
      await sleep(1200, run);
    }

    const bad = BAD && Math.random() < 0.34;
    send({
      type: 'result',
      session,
      values: {
        systolic: bad ? 72 : truth.sys,
        diastolic: bad ? 80 : truth.dia,
        heart_rate: truth.hr,
        spo2: truth.spo2,
        temperature: truth.temp,
      },
      quality: { spo2: 'good', bp: bad ? 'poor' : 'good', temperature: 'settled' },
    });
    console.log(`Session ${session}: result sent${bad ? ' (deliberately bad)' : ''}`);
  } catch {
    console.log(`Session ${session}: aborted`);
  } finally {
    battery = Math.max(20, battery - 1);
    current = null;
    send({ type: 'status', state: 'idle', battery, charging: false });
  }
}

function connect() {
  console.log(`Connecting to ${URL_} as ${ID}…`);
  ws = new WebSocket(URL_, { headers: { 'x-device-id': ID, 'x-device-token': TOKEN } });
  ws.on('open', () => {
    console.log('Connected');
    send({ type: 'hello', firmware: 'sim-1.0.0', battery, charging: false, state: 'idle' });
  });
  ws.on('unexpected-response', (req, res) => {
    console.error(`Server rejected the device: HTTP ${res.statusCode}. Check --id and --token.`);
  });
  ws.on('message', (data) => {
    const msg = JSON.parse(data.toString());
    if (msg.type === 'welcome') console.log(`Registered at ${msg.station}`);
    if (msg.type === 'start') {
      if (current) return send({ type: 'error', session: msg.session, code: 'busy', message: 'Device busy' });
      console.log(`Start measurement for ${msg.patient?.initials} (${msg.session})`);
      measure(msg.session);
    }
    if (msg.type === 'abort' && current?.session === msg.session) {
      current.cancel?.();
      send({ type: 'aborted', session: msg.session, reason: 'server' });
    }
    if (msg.type === 'error') console.warn('Server error:', msg.message);
  });
  ws.on('close', (code) => {
    console.log(`Disconnected (${code}). Reconnecting in 3 s…`);
    if (current) current.cancel?.();
    setTimeout(connect, 3000);
  });
  ws.on('error', (err) => console.error('Socket error:', err.message));
}

connect();
setInterval(() => send({ type: 'status', state: current ? 'measuring' : 'idle', battery, charging: false }), 30000);
