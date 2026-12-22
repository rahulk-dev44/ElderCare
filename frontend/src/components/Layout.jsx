import { useRef, useState } from 'react';
import { NavLink, Navigate, Outlet } from 'react-router-dom';
import {
  CalendarCheck, ClipboardList, ClipboardPlus, Home, LayoutDashboard, LogOut,
  MessageCircle, Pill, TriangleAlert, UserCog, Users,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { LanguageSelect, useLanguage } from '../language';
import ProfileMenu from './ProfileMenu';
import { ThemeToggle } from '../theme';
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
  handoff: ClipboardList,
};

// Page frame, responsive:
//   < 900px : top bar (brand + language/theme/logout controls) and a bottom
//             tab bar with icons (thumb-friendly on a caregiver's phone).
//   >= 900px: left sidebar with brand, vertical nav, language select and a
//             user footer; top bar / tab bar are hidden by styles.css.
// Labels go through useLanguage().t() — Dictionary keys are the English text.
export default function Layout() {
  const { user, logout } = useAuth();
  const { t } = useLanguage();
  if (!user) return <Navigate to="/login" replace />;
  const links = navByRole[user.role] || [];
  const home = roleHome[user.role];
  const roleLabel = t(user.role.charAt(0).toUpperCase() + user.role.slice(1));

  // Mobile tab-pressed popup: names the tapped tab above the bottom bar
  // (tabs are icon-only on small phones, so this confirms where you landed).
  const [tabToast, setTabToast] = useState(null);
  const tabTimer = useRef(null);
  const showTabToast = (label) => {
    clearTimeout(tabTimer.current);
    setTabToast({ label, nonce: Date.now() });
    tabTimer.current = setTimeout(() => setTabToast(null), 1400);
  };

  const navLink = (l, withActiveEnd, onClick) => {
    const Icon = ICONS[l.icon] || Home;
    return (
      <NavLink key={l.to} to={l.to} end={withActiveEnd && l.to === home} aria-label={t(l.label)} onClick={onClick}>
        <Icon size={22} strokeWidth={2} aria-hidden="true" />
        <span>{t(l.label)}</span>
      </NavLink>
    );
  };

  return (
    <div className="app">
      {/* Desktop sidebar (hidden on small screens) */}
      <aside className="sidebar">
        <div className="sidebar-brand">
          <span className="brand-icon"><Pill size={20} aria-hidden="true" /></span>
          ElderCare
        </div>
        <nav className="sidebar-nav" aria-label={t('Main menu')}>
          {links.map((l) => navLink(l, true))}
        </nav>
        <div className="sidebar-foot">
          <ProfileMenu variant="up" showLabel />
          <div className="sidebar-controls">
            <ThemeToggle />
            <button className="icon-btn" onClick={logout} aria-label={t('Log out')} title={t('Log out')}>
              <LogOut size={19} aria-hidden="true" />
            </button>
          </div>
          <LanguageSelect />
        </div>
      </aside>

      {/* Mobile top bar (hidden on desktop) */}
      <header className="topbar">
        <div className="topbar-brand">
          <span className="brand-icon brand-icon-sm"><Pill size={17} aria-hidden="true" /></span>
          <span>
            <strong>ElderCare</strong>
            <span className="whoami">{user.name} &middot; {roleLabel}</span>
          </span>
        </div>
        <div className="topbar-controls">
          <LanguageSelect hideLabel />
          <ThemeToggle className="icon-btn icon-btn-on-dark" />
          <ProfileMenu variant="down" />
        </div>
      </header>

      <main className="content">
        <Outlet />
      </main>

      {/* Mobile bottom tabs (hidden on desktop) */}
      {links.length > 1 && (
        <nav className="tabbar" aria-label={t('Main menu')}>
          {links.map((l) => navLink(l, true, () => showTabToast(t(l.label))))}
        </nav>
      )}
      {tabToast && (
        <div key={tabToast.nonce} className="tab-toast" role="status">{tabToast.label}</div>
      )}
    </div>
  );
}
