import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import Activate from './pages/Activate.jsx';
import Home from './pages/Home.jsx';
import Patients from './pages/Patients.jsx';
import PatientRecord from './pages/PatientRecord.jsx';
import VitalsStation from './pages/VitalsStation.jsx';
import Queue from './pages/Queue.jsx';
import Consultation from './pages/Consultation.jsx';
import Labs from './pages/Labs.jsx';
import Users from './pages/Users.jsx';
import Devices from './pages/Devices.jsx';
import Billing from './pages/Billing.jsx';
import Audit from './pages/Audit.jsx';
import Portal from './pages/Portal.jsx';
import { STAFF } from './util.js';

function RequireAuth({ children }) {
  const { user } = useAuth();
  const location = useLocation();
  if (user === undefined) return <div className="loading"><span className="spinner" /></div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return children;
}

function Only({ roles, children }) {
  const { user } = useAuth();
  if (!roles.includes(user.role)) return <div className="card">You do not have access to this page.</div>;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/activate" element={<Activate />} />
      <Route element={<RequireAuth><Layout /></RequireAuth>}>
        <Route index element={<Home />} />
        <Route path="patients" element={<Only roles={STAFF}><Patients /></Only>} />
        <Route path="patients/:id" element={<Only roles={STAFF}><PatientRecord /></Only>} />
        <Route path="vitals" element={<Only roles={['NURSE', 'DOCTOR']}><VitalsStation /></Only>} />
        <Route path="queue" element={<Only roles={STAFF}><Queue /></Only>} />
        <Route path="encounters/:id" element={<Only roles={['DOCTOR']}><Consultation /></Only>} />
        <Route path="labs" element={<Only roles={['ADMIN', 'DOCTOR']}><Labs /></Only>} />
        <Route path="admin/users" element={<Only roles={['ADMIN']}><Users /></Only>} />
        <Route path="admin/devices" element={<Only roles={['ADMIN']}><Devices /></Only>} />
        <Route path="admin/billing" element={<Only roles={['ADMIN']}><Billing /></Only>} />
        <Route path="admin/audit" element={<Only roles={['ADMIN']}><Audit /></Only>} />
        <Route path="portal/:section" element={<Only roles={['PATIENT']}><Portal /></Only>} />
        <Route path="*" element={<div className="card">Page not found.</div>} />
      </Route>
    </Routes>
  );
}
