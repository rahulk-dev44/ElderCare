import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth/AuthContext';
import ProtectedRoute from './auth/ProtectedRoute';
import Layout from './components/Layout';
import { roleHome } from './nav';
import Landing from './pages/Landing';
import Today from './pages/caregiver/Today';
import CaregiverResidents from './pages/caregiver/Residents';
import ManagerDashboard from './pages/manager/Dashboard';
import ManagerResidents from './pages/manager/Residents';
import Staff from './pages/manager/Staff';
import Alerts from './pages/manager/Alerts';
import Inventory from './pages/manager/Inventory';
import DoctorHome from './pages/doctor/Home';
import DoctorResidents from './pages/doctor/Residents';
import PrescribePick from './pages/doctor/PrescribePick';
import Prescribe from './pages/doctor/Prescribe';
import ResidentDetail from './pages/shared/ResidentDetail';
import MissedDoses from './pages/shared/MissedDoses';
import ManagerSettings from './pages/manager/Settings';
import DoseHistory from './pages/shared/DoseHistory';
import ShiftNotes from './pages/shared/ShiftNotes';
import FamilyPortal from './pages/shared/FamilyPortal';

export default function App() {
  const { user } = useAuth();

  return (
    <Routes>
      {/* Signed-out landing page (photos + features + sign-in form) */}
      <Route path="/login" element={user ? <Navigate to={roleHome[user.role]} replace /> : <Landing />} />
      <Route path="/" element={user ? <Navigate to={roleHome[user.role]} replace /> : <Landing />} />
      <Route path="/family/:token" element={<FamilyPortal />} />

      {/* Every page below is inside the Layout (top bar + tab bar) */}
      <Route element={<Layout />}>
        {/* ---- Caregiver (Person A) ---- */}
        <Route path="/caregiver/today" element={<ProtectedRoute roles={['caregiver']}><Today /></ProtectedRoute>} />
        <Route path="/caregiver/residents" element={<ProtectedRoute roles={['caregiver']}><CaregiverResidents /></ProtectedRoute>} />
        <Route path="/caregiver/residents/:id" element={<ProtectedRoute roles={['caregiver']}><ResidentDetail /></ProtectedRoute>} />
        <Route path="/caregiver/residents/:id/history" element={<ProtectedRoute roles={['caregiver']}><DoseHistory /></ProtectedRoute>} />
        <Route path="/caregiver/handoff" element={<ProtectedRoute roles={['caregiver']}><ShiftNotes /></ProtectedRoute>} />

        {/* ---- Manager ---- */}
        <Route path="/manager" element={<ProtectedRoute roles={['manager']}><ManagerDashboard /></ProtectedRoute>} />
        <Route path="/manager/residents" element={<ProtectedRoute roles={['manager']}><ManagerResidents /></ProtectedRoute>} />
        <Route path="/manager/residents/:id" element={<ProtectedRoute roles={['manager']}><ResidentDetail /></ProtectedRoute>} />
        <Route path="/manager/residents/:id/history" element={<ProtectedRoute roles={['manager']}><DoseHistory /></ProtectedRoute>} />
        <Route path="/manager/staff" element={<ProtectedRoute roles={['manager']}><Staff /></ProtectedRoute>} />
        <Route path="/manager/alerts" element={<ProtectedRoute roles={['manager']}><Alerts /></ProtectedRoute>} />
        <Route path="/manager/medicines" element={<ProtectedRoute roles={['manager']}><Inventory /></ProtectedRoute>} />
        <Route path="/manager/missed" element={<ProtectedRoute roles={['manager']}><MissedDoses /></ProtectedRoute>} />
        <Route path="/manager/handoff" element={<ProtectedRoute roles={['manager']}><ShiftNotes /></ProtectedRoute>} />
        <Route path="/manager/settings" element={<ProtectedRoute roles={['manager']}><ManagerSettings /></ProtectedRoute>} />

        {/* ---- Doctor ---- */}
        <Route path="/doctor" element={<ProtectedRoute roles={['doctor']}><DoctorHome /></ProtectedRoute>} />
        <Route path="/doctor/residents" element={<ProtectedRoute roles={['doctor']}><DoctorResidents /></ProtectedRoute>} />
        <Route path="/doctor/residents/:id" element={<ProtectedRoute roles={['doctor']}><ResidentDetail /></ProtectedRoute>} />
        <Route path="/doctor/residents/:id/history" element={<ProtectedRoute roles={['doctor']}><DoseHistory /></ProtectedRoute>} />
        <Route path="/doctor/prescribe" element={<ProtectedRoute roles={['doctor']}><PrescribePick /></ProtectedRoute>} />
        <Route path="/doctor/prescribe/:residentId" element={<ProtectedRoute roles={['doctor']}><Prescribe /></ProtectedRoute>} />
        <Route path="/doctor/missed" element={<ProtectedRoute roles={['doctor']}><MissedDoses /></ProtectedRoute>} />
        <Route path="/doctor/handoff" element={<ProtectedRoute roles={['doctor']}><ShiftNotes /></ProtectedRoute>} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
