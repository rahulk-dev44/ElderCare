// Where each role lands after login, and which links appear in their menu.
// Person B and C: add your links to the right role below (one line each),
// then add the matching <Route> in App.jsx.
export const roleHome = {
  manager: '/manager',
  doctor: '/doctor',
  caregiver: '/caregiver/today',
};

export const navByRole = {
  caregiver: [
    { to: '/caregiver/today', label: 'Today' },
  ],
  manager: [
    { to: '/manager', label: 'Dashboard' },
    { to: '/manager/residents', label: 'Residents' },
    { to: '/manager/staff', label: 'Staff' },
    { to: '/manager/alerts', label: 'Alerts' },
    { to: '/manager/medicines', label: 'Medicines' },
    { to: '/manager/missed', label: 'Missed' },
  ],
  doctor: [
    { to: '/doctor', label: 'Home' },
    { to: '/doctor/residents', label: 'Residents' },
    { to: '/doctor/prescribe', label: 'Prescribe' },
    { to: '/doctor/missed', label: 'Missed' },
  ],
};
