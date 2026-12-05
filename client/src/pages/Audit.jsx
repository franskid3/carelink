import { useState } from 'react';
import { get } from '../api.js';
import { useLoad } from '../hooks.js';
import { ROLE_LABEL, fmtDateTime, titleCase } from '../util.js';
import { ErrorBox, Loading } from '../components/ui.jsx';

export default function Audit() {
  const { data, loading, error } = useLoad(() => get('/admin/audit'), []);
  const [filter, setFilter] = useState('');
  const rows = (data || []).filter((a) => !filter || `${a.action} ${a.userName} ${a.entity}`.toLowerCase().includes(filter.toLowerCase()));
  return (
    <>
      <div className="page-head"><div><h1>Audit log</h1><p>Every login, record view and change, with who did it and when. Latest 300 entries.</p></div></div>
      <div className="card">
        <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter by action or person…" style={{ maxWidth: 360 }} />
        <ErrorBox error={error} />
        {loading ? <Loading /> : (
          <div className="table-wrap mt"><table>
            <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Record</th><th>Details</th></tr></thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id}>
                  <td className="small">{fmtDateTime(a.createdAt)}</td>
                  <td>{a.userName || '—'}<div className="small muted">{ROLE_LABEL[a.userRole] || ''}</div></td>
                  <td>{titleCase(a.action)}</td>
                  <td className="small">{a.entity ? `${a.entity} ${String(a.entityId).slice(0, 8)}` : '—'}</td>
                  <td className="small muted" style={{ maxWidth: 280, wordBreak: 'break-word' }}>{a.details ? JSON.stringify(a.details) : ''}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>
    </>
  );
}
