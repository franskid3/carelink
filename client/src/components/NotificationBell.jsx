import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { get, post } from '../api.js';
import { useSocketEvent } from '../socket.js';
import { fmtDateTime } from '../util.js';
import { useToast } from './Toasts.jsx';

function urlBase64ToUint8Array(base64) {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

export async function enablePush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    throw new Error('This browser does not support notifications. On iPhone, add CareLink to your Home Screen first, then open it from there.');
  }
  const { enabled, publicKey } = await get('/push/key');
  if (!enabled) throw new Error('Phone notifications are not configured on the server yet.');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Notifications were not allowed.');
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) }));
  await post('/push/subscribe', sub.toJSON());
}

export const pushGranted = () => typeof Notification !== 'undefined' && Notification.permission === 'granted';

export default function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState({ items: [], unread: 0 });
  const ref = useRef(null);
  const navigate = useNavigate();
  const toast = useToast();

  const load = () => get('/notifications').then(setData).catch(() => {});
  useEffect(() => {
    load();
  }, []);
  useEffect(() => {
    const close = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  useSocketEvent('notification', (n) => {
    setData((d) => ({ items: [n, ...d.items].slice(0, 30), unread: d.unread + 1 }));
    toast(n.title, n.body);
  });

  const openItem = async (n) => {
    if (!n.readAt) await post(`/notifications/${n.id}/read`).catch(() => {});
    setOpen(false);
    load();
    if (n.link) navigate(n.link);
  };

  const readAll = async () => {
    await post('/notifications/read-all');
    load();
  };

  const turnOnPush = async () => {
    try {
      await enablePush();
      toast('Phone notifications on', 'You will be notified even when CareLink is closed.');
    } catch (e) {
      toast('Could not turn on notifications', e.message, 9000);
    }
  };

  return (
    <div className="bell" ref={ref}>
      <button className="btn btn-sm" onClick={() => setOpen((o) => !o)} aria-label="Notifications">
        🔔
        {data.unread > 0 && <span className="count">{data.unread}</span>}
      </button>
      {open && (
        <div className="dropdown">
          <div className="head">
            <strong>Notifications</strong>
            <button className="btn btn-ghost btn-sm" onClick={readAll}>Mark all read</button>
          </div>
          {!pushGranted() && (
            <div className="item" onClick={turnOnPush}>
              <strong>Turn on phone notifications</strong>
              <p>Get alerts even when the app is closed.</p>
            </div>
          )}
          {data.items.length === 0 && <div className="item"><p>No notifications yet.</p></div>}
          {data.items.map((n) => (
            <div key={n.id} className={`item${n.readAt ? '' : ' unread'}`} onClick={() => openItem(n)}>
              <strong>{n.title}</strong>
              <p>{n.body}</p>
              <small>{fmtDateTime(n.createdAt)}</small>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
