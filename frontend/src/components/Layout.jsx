import { NavLink, Navigate, Outlet } from 'react-router-dom';
import {
  CalendarCheck, ClipboardPlus, Home, LayoutDashboard, LogOut,
  MessageCircle, Pill, TriangleAlert, UserCog, Users,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { navByRole, roleHome } from '../nav';

// Icons for nav.js links, by key.
const ICONS = {
  today: CalendarCheck,
  dashboard: LayoutDashboard,
  residents: Users,
  staff: UserCog,
  alerts: MessageCircle,
  medicines: Pill,
  missed: TriangleAlert,
  home: Home,
  prescribe: ClipboardPlus,
};

function initials(name) {
  return (name || '?').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
}

// Page frame, responsive:
//   < 900px : top bar (brand + logout) and a bottom tab bar with icons
//             (thumb-friendly on a caregiver's phone).
//   >= 900px: left sidebar with brand, vertical nav and a user footer;
//             top bar / tab bar are hidden by styles.css.
export default function Layout() {
  const { user, logout } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  const links = navByRole[user.role] || [];
  const home = roleHome[user.role];

  const navLink = (l, withActiveEnd) => {
    const Icon = ICONS[l.icon] || Home;
    return (
      <NavLink key={l.to} to={l.to} end={withActiveEnd && l.to === home}>
        <Icon size={22} strokeWidth={2} aria-hidden="true" />
        <span>{l.label}</span>
      </NavLink>
    );
  };

  return (
    <div className="app">
      {/* Desktop sidebar (hidden on small screens) */}
      <aside className="sidebar">
        <div className="sidebar-brand">
          <span className="brand-icon"><Pill size={20} aria-hidden="true" /></span>
          MedCare
        </div>
        <nav className="sidebar-nav" aria-label="Main">
          {links.map((l) => navLink(l, true))}
        </nav>
        <div className="sidebar-foot">
          <span className="avatar" aria-hidden="true">{initials(user.name)}</span>
          <span className="who">
            <span className="who-name">{user.name}</span>
            <span className="whoami">{user.role}</span>
          </span>
          <button className="icon-btn" onClick={logout} aria-label="Log out" title="Log out">
            <LogOut size={19} aria-hidden="true" />
          </button>
        </div>
      </aside>

      {/* Mobile top bar (hidden on desktop) */}
      <header className="topbar">
        <div className="topbar-brand">
          <span className="brand-icon brand-icon-sm"><Pill size={17} aria-hidden="true" /></span>
          <span>
            <strong>MedCare</strong>
            <span className="whoami">{user.name} &middot; {user.role}</span>
          </span>
        </div>
        <button className="icon-btn icon-btn-on-dark" onClick={logout} aria-label="Log out" title="Log out">
          <LogOut size={19} aria-hidden="true" />
        </button>
      </header>

      <main className="content">
        <Outlet />
      </main>

      {/* Mobile bottom tabs (hidden on desktop) */}
      {links.length > 1 && (
        <nav className="tabbar" aria-label="Main">
          {links.map((l) => navLink(l, true))}
        </nav>
      )}
    </div>
  );
}
