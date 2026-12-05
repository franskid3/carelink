# CareLink device protocol, version 1

How an ESP32-C6 vitals monitor talks to the CareLink server.

## Connection

- Secure WebSocket: `wss://<your-app>.onrender.com/device` (`ws://<laptop-ip>:4000/device` for local testing)
- Two HTTP headers on the upgrade request:
  - `x-device-id`: the device code, e.g. `STATION-1`
  - `x-device-token`: the secret token shown once when the admin creates the device (Admin > Devices)
- A wrong code or token gets `HTTP 401` and the connection is refused.
- The server pings every 25 s. ESP-IDF's `esp_websocket_client` answers pings automatically.
  If no pong or message arrives within about 50 s, the server drops the connection.
- If the connection drops, reconnect after a few seconds. A measurement in progress is marked as failed
  on the server, so the device should release the cuff and go back to idle.

Every message is a JSON text frame with `"v": 1` and a `"type"`.

## Server to device

| type | Fields | Meaning |
|---|---|---|
| `welcome` | `device`, `station`, `serverTime` | Sent after connecting |
| `start` | `session`, `patient: { initials, hospitalNumber }`, `steps: ["spo2","bp","temp"]` | Start a measurement. Show the initials on the OLED. |
| `abort` | `session` | Stop now and **release the cuff immediately** |
| `error` | `message` | The server could not understand a message |

## Device to server

| type | Fields | When |
|---|---|---|
| `hello` | `firmware`, `battery` (0-100), `charging` (bool), `state` | Right after connecting |
| `status` | `battery`, `charging`, `state` (`idle` / `measuring`) | Every 30 s and when the state changes |
| `progress` | `session`, `phase`, `message`, optional `pressure`, `spo2`, `heart_rate`, `temperature`, `percent` | During a measurement, about 2-4 times per second |
| `result` | `session`, `values`, `quality` | Measurement finished |
| `error` | `session`, `code`, `message` | Measurement failed (cuff not detected, no pulse signal, sensor fault…) |
| `aborted` | `session`, `reason` (`button`, `overpressure`, `server`) | Measurement stopped. Always release the cuff first. |

### Phases

`spo2` → `release` (reverse pulse to empty the cuff) → `inflate` → `deflate` (bleed, measuring) → `dump` (reverse pulse) → `temp`

The web app shows a live pressure gauge during `release`, `inflate`, `deflate` and `dump`.

### Result example

```json
{
  "v": 1,
  "type": "result",
  "session": "4d7161fb-e3a4-4a82-9c3e-0fb17c6b2070",
  "values": { "systolic": 121, "diastolic": 79, "heart_rate": 74, "spo2": 98, "temperature": 36.8 },
  "quality": { "spo2": "good", "bp": "good", "temperature": "settled" }
}
```

- Leave out any value the device could not measure. The nurse can retake or type it.
- `quality.spo2` / `quality.bp`: `good` or `poor`. `quality.temperature`: `settled` or `unsettled`.
  Poor quality shows a warning to the nurse.
- The server checks every value. Impossible readings (for example systolic not above diastolic) block saving
  and the nurse must retake.

## Rules the firmware must keep, whatever the server says

- Pressure limit (about 300 mmHg): stop the pump and release.
- Inflation timeout (about 20 s): stop and release.
- The physical STOP button always releases the cuff and sends `aborted` with `reason: "button"`.
- The server times a measurement out after 8 minutes. The device should finish well before that.
- Only one measurement at a time. If a `start` arrives while busy, reply with `error`, `code: "busy"`.

## Testing without hardware

`npm run sim -- --url wss://<your-app>.onrender.com/device --id STATION-1 --token <token>`
(`--fast` for a 10-second measurement, `--bad` to sometimes return an impossible reading so you can demo Retake.)
