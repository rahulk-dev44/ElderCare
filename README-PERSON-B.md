# Person B: code drop

**Needs Person A's code first** (login, `Layout`, `Toast`, `ProtectedRoute`, `utils.js`). Pull `main` after Person A's pull request is merged, then add these files.

| Part | Files |
|---|---|
| Users API (`/users`) | `backend/src/routes/users.js` |
| Residents API (`/residents`, caregiver assignment, a resident's health reports) | `backend/src/routes/residents.js` |
| Health reports API (`POST /health-reports`) | `backend/src/routes/healthReports.js` |
| Validation helpers (`isValidDate`, `isEmail`, `parseId` ...) | `backend/src/utils/validate.js` |
| Manager: Residents list + add, Staff page | `frontend/src/pages/manager/Residents.jsx`, `Staff.jsx` |
| Doctor: Residents list | `frontend/src/pages/doctor/Residents.jsx` |
| Resident detail (manager and doctor share it) | `frontend/src/pages/shared/ResidentDetail.jsx` |
| Shared components + styles | `frontend/src/components/ResidentList.jsx`, `ResidentForm.jsx`, `frontend/src/pages/people.css` |

## 1. Add the files

Unzip so `backend/` and `frontend/` merge into your repo root. Only **new files** are added.

## 2. Make 4 small edits by hand

**`backend/src/routes/index.js`**: uncomment the three Person B lines:
```js
router.use('/users', require('./users'));
router.use('/residents', require('./residents'));
router.use('/health-reports', require('./healthReports'));
```

**`frontend/src/nav.js`**: replace the commented Person B lines with real ones:
```js
manager: [
  { to: '/manager', label: 'Dashboard' },
  { to: '/manager/residents', label: 'Residents' },
  { to: '/manager/staff', label: 'Staff' },
  // Person C: ...
],
doctor: [
  { to: '/doctor', label: 'Home' },
  { to: '/doctor/residents', label: 'Residents' },
  // Person C: ...
],
```

**`frontend/src/App.jsx`**: add the imports at the top:
```jsx
import ManagerResidents from './pages/manager/Residents';
import Staff from './pages/manager/Staff';
import DoctorResidents from './pages/doctor/Residents';
import ResidentDetail from './pages/shared/ResidentDetail';
```
and these routes in the Manager and Doctor sections (inside the `<Route element={<Layout />}>`):
```jsx
<Route path="/manager/residents" element={<ProtectedRoute roles={['manager']}><ManagerResidents /></ProtectedRoute>} />
<Route path="/manager/residents/:id" element={<ProtectedRoute roles={['manager']}><ResidentDetail /></ProtectedRoute>} />
<Route path="/manager/staff" element={<ProtectedRoute roles={['manager']}><Staff /></ProtectedRoute>} />

<Route path="/doctor/residents" element={<ProtectedRoute roles={['doctor']}><DoctorResidents /></ProtectedRoute>} />
<Route path="/doctor/residents/:id" element={<ProtectedRoute roles={['doctor']}><ResidentDetail /></ProtectedRoute>} />
```

**Optional tip:** the doctor's "Home" page is only a placeholder. After Person C adds the prescribe page, agree as a team whether to make `/doctor/residents` the doctor's landing page (change `roleHome.doctor` in `nav.js`).

## 3. Run

No new packages are needed.
```bash
cd backend && npm run dev          # terminal 1
cd frontend && npm run dev         # terminal 2  -> http://localhost:5173
```
Log in as `manager@medcare.test` (Residents and Staff tabs) or `doctor@medcare.test` (Residents tab). Password for all seed users: `Password@123`.

## 4. What was tested

**API** (every status code in `API.md` sections 4, 5 and 8):
- Users: list and role filter, create (email stored lowercase, duplicates in any letter case give `409 EMAIL_EXISTS`), validation, rename, deactivating a caregiver who still has residents gives `409`, manager accounts are protected (`403`), new users can log in.
- Residents: manager and doctor see everyone, a caregiver sees **only their own** (and gets `403` for anyone else's), search, detail with current prescriptions and times, create, edit, deactivate and reactivate.
- Caregiver limit: assigning a 6th resident gives `409 CAREGIVER_FULL`, including when a resident is reactivated. Two managers assigning at the same moment for the last free slot: one gets `200`, the other `409`, and the caregiver ends with exactly 5 (the caregiver row is locked inside a transaction).
- Health reports: only doctors can write them, `doctor_id` always comes from the token (a spoofed `doctor_id` in the body is ignored), impossible dates like `2026-02-31` give `400`, newest first.

**Screens** (phone size, real browser): searching, adding a resident (full caregivers are greyed out in the picker), editing, changing caregiver, deactivating, adding and deactivating staff, a doctor adding a health report, and the doctor not seeing any manager-only buttons or pages.

## 5. Decisions worth knowing

- `GET /users` lists **doctors and caregivers** (including inactive, so they can be reactivated). Manager accounts are not shown or editable there. `resident_count` is included for caregivers only.
- `resident_count` counts **active** residents, the same rule as the 5-resident limit.
- Passwords must be 8 to 72 characters (72 is bcrypt's limit).
- Deactivating a resident does not delete any history. The scheduler stops creating new doses for them.
- A resident whose caregiver was deactivated later cannot be reactivated until a new caregiver is assigned.

## 6. For Person C

In `ResidentDetail.jsx` there is a commented spot (under "Current medicines") for a **Prescribe** button for doctors. The current-medicines list there already reads from `GET /residents/:id`, so new prescriptions show up automatically.

## 7. Commit

```bash
git checkout -b person-b/users-and-residents
git add .
git commit -m "Add users, residents and health reports (API and screens)"
git push -u origin person-b/users-and-residents
```
Open a Pull Request and ask a teammate to review it.
