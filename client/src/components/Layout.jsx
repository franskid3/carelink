import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { BRAND } from '../config.js';
import { ROLE_LABEL, initials } from '../util.js';
import { useSocketEvent } from '../socket.js';
import { useToast } from './Toasts.jsx';
import NotificationBell from './NotificationBell.jsx';

const NAV = {
  ADMIN: [
    ['/', 'Dashboard'],
    ['/patients', 'Patients'],
    ['/queue', 'Waiting room'],
    ['/labs', 'Lab results'],
    ['/admin/billing', 'Billing'],
    ['/admin/users', 'Staff'],
    ['/admin/devices', 'Devices'],
    ['/admin/audit', 'Audit log'],
  ],
  NURSE: [
    ['/', 'Dashboard'],
    ['/vitals', 'Take vitals'],
    ['/queue', 'Waiting room'],
    ['/patients', 'Patients'],
  ],
  DOCTOR: [
    ['/', 'Dashboard'],
    ['/queue', 'Waiting room'],
    ['/patients', 'Patients'],
    ['/labs', 'Lab results'],
    ['/vitals', 'Take vitals'],
  ],
  PATIENT: [
    ['/', 'Home'],
    ['/portal/visits', 'My visits'],
    ['/portal/vitals', 'My vitals'],
    ['/portal/prescriptions', 'Prescriptions'],
    ['/portal/labs', 'Lab results'],
    ['/portal/appointments', 'Appointments'],
    ['/portal/billing', 'Account'],
  ],
};

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();

  // Live call-in announcements for staff (patients get theirs on the portal home)
  useSocketEvent('queue:callin', (e) => {
    if (user.role === 'PATIENT' || e.doctorName === user.fullName) return;
    toast(`Queue #${e.queueNumber ?? '–'} called in`, `${e.doctorName} is ready for ${e.patientName} in ${e.room}.`, 10000);
  });

  const doLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <img src={BRAND.logos.college} alt="College of Health Sciences crest" />
          <div>
            <strong>{BRAND.appName}</strong>
            <span>{BRAND.college}</span>
          </div>
        </div>
        {NAV[user.role].map(([to, label]) => (
          <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
            {label}
          </NavLink>
        ))}
        {/* <div className="sidebar-foot">
          <img src={BRAND.logos.nunsa} alt="NUNSA FULafia Chapter logo" />
          <small>In partnership with {BRAND.association}</small>
        </div> */}
      </aside>
      <div className="main">
        <header className="topbar">
          <div className="uni">
            <img src={BRAND.logos.university} alt="Federal University of Lafia logo" />
            <div>
              <strong>{BRAND.institution}</strong>
              <small>{BRAND.college} · {BRAND.appName} prototype</small>
            </div>
          </div>
          <div className="spacer" />
          <NotificationBell />
          <div className="user-chip">
            <div className="who">
              <strong>{user.fullName}</strong>
              <small>{ROLE_LABEL[user.role]}{user.room ? ` · ${user.room}` : ''}</small>
            </div>
            <div className="avatar" style={{ width: 36, height: 36, fontSize: '0.85rem' }}>{initials(user.fullName)}</div>
          </div>
          <button className="btn btn-sm" onClick={doLogout}>Log out</button>
        </header>
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
