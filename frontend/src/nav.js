// Where each role lands after login, and which links appear in their menu.
// Person B and C: add your links to the right role below (one line each),
// then add the matching <Route> in App.jsx.
// `icon` is a key into the icon map in components/Layout.jsx (lucide-react).
export const roleHome = {
  manager: '/manager',
  doctor: '/doctor',
  caregiver: '/caregiver/today',
};

export const navByRole = {
  caregiver: [
    { to: '/caregiver/today', label: 'Today', icon: 'today' },
    { to: '/caregiver/residents', label: 'Residents', icon: 'residents' },
    { to: '/caregiver/handoff', label: 'Handoff', icon: 'handoff' },
  ],
  manager: [
    { to: '/manager', label: 'Dashboard', icon: 'dashboard' },
    { to: '/manager/residents', label: 'Residents', icon: 'residents' },
    { to: '/manager/staff', label: 'Staff', icon: 'staff' },
    { to: '/manager/alerts', label: 'Alerts', icon: 'alerts' },
    { to: '/manager/medicines', label: 'Medicines', icon: 'medicines' },
    { to: '/manager/missed', label: 'Missed', icon: 'missed' },
    { to: '/manager/handoff', label: 'Handoff', icon: 'handoff' },
    // Settings lives in the profile popup (components/ProfileMenu.jsx), not the nav bar.
  ],
  doctor: [
    { to: '/doctor', label: 'Home', icon: 'home' },
    { to: '/doctor/residents', label: 'Residents', icon: 'residents' },
    { to: '/doctor/prescribe', label: 'Prescribe', icon: 'prescribe' },
    { to: '/doctor/missed', label: 'Missed', icon: 'missed' },
    { to: '/doctor/handoff', label: 'Handoff', icon: 'handoff' },
  ],
};
