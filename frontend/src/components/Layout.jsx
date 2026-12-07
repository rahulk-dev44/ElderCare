import { NavLink, Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { navByRole } from '../nav';

// Page frame: top bar with the user and a logout button, the page content,
// and a bottom tab bar (easy to reach with a thumb on a phone).
export default function Layout() {
  const { user, logout } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  const links = navByRole[user.role] || [];

  return (
    <div className="app">
      <header className="topbar">
        <div>
          <strong>MedCare</strong>
          <span className="whoami">{user.name} &middot; {user.role}</span>
        </div>
        <button className="btn-link" onClick={logout}>Log out</button>
      </header>

      <main className="content">
        <Outlet />
      </main>

      {links.length > 1 && (
        <nav className="tabbar">
          {links.map((l) => (
            <NavLink key={l.to} to={l.to} end>{l.label}</NavLink>
          ))}
        </nav>
      )}
    </div>
  );
}
