import { useMemo, useState } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { VITALS } from '../vitals.js';
import { Empty } from './ui.jsx';

const METRICS = [
  ['bp', 'Blood pressure'],
  ['heart_rate', 'Heart rate'],
  ['spo2', 'SpO₂'],
  ['temperature', 'Temperature'],
  ['weight', 'Weight'],
];

const fmt = (d) => new Date(d).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' });

export default function VitalsChart({ observations = [] }) {
  const [metric, setMetric] = useState('bp');
  const data = useMemo(() => {
    const codes = metric === 'bp' ? ['systolic', 'diastolic'] : [metric];
    const byTime = new Map();
    for (const o of observations) {
      if (!codes.includes(o.code)) continue;
      const key = o.sessionId || o.encounterId || o.takenAt;
      const row = byTime.get(key) || { t: new Date(o.takenAt).getTime() };
      row[o.code] = o.value;
      byTime.set(key, row);
    }
    return [...byTime.values()].sort((a, b) => a.t - b.t);
  }, [observations, metric]);

  const codes = metric === 'bp' ? ['systolic', 'diastolic'] : [metric];
  const colors = ['#166534', '#c99a2e'];
  const normal = metric !== 'bp' ? VITALS[metric]?.normal : null;

  return (
    <div>
      <div className="row mb">
        {METRICS.map(([k, label]) => (
          <button key={k} className={`btn btn-sm ${metric === k ? 'btn-primary' : ''}`} onClick={() => setMetric(k)}>
            {label}
          </button>
        ))}
      </div>
      {data.length === 0 ? (
        <Empty>No readings for this measurement yet.</Empty>
      ) : (
        <div style={{ width: '100%', height: 260 }}>
          <ResponsiveContainer>
            <LineChart data={data} margin={{ top: 8, right: 16, left: -8, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} scale="time" tickFormatter={fmt} fontSize={12} />
              <YAxis fontSize={12} domain={['auto', 'auto']} unit={metric === 'bp' ? '' : ''} />
              {normal && <ReferenceArea y1={normal[0]} y2={normal[1]} fill="#dcfce7" fillOpacity={0.6} />}
              {metric === 'bp' && <ReferenceArea y1={60} y2={140} fill="#dcfce7" fillOpacity={0.35} />}
              <Tooltip labelFormatter={(t) => new Date(t).toLocaleString('en-NG')} formatter={(v, n) => [`${v} ${VITALS[n]?.unit ?? ''}`, VITALS[n]?.label ?? n]} />
              {codes.length > 1 && <Legend formatter={(n) => VITALS[n]?.label ?? n} />}
              {codes.map((c, i) => (
                <Line key={c} type="monotone" dataKey={c} stroke={colors[i]} strokeWidth={2.5} dot={{ r: 4 }} isAnimationActive={false} />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
