import { Navigate } from 'react-router-dom';
import { useAuth } from './AuthContext';
import { roleHome } from '../nav';

// Wrap a page so only the listed roles can open it:
//   <ProtectedRoute roles={['caregiver']}><DueNow /></ProtectedRoute>
// Not logged in -> /login.  Wrong role -> sent to their own home page.
export default function ProtectedRoute({ roles, children }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to={roleHome[user.role]} replace />;
  return children;
}
