# Person C: code drop

**Needs Person A's and Person B's code first** (it uses A's login, scheduler and layout, and B's `validate.js`, `ResidentList` and `ResidentDetail`). Pull `main` after both pull requests are merged, then add these files.

| Part | Files |
|---|---|
| Medicines API: list, alerts, add, edit, restock | `backend/src/routes/medicines.js` |
| Prescriptions API: read, create (with schedule times), stop | `backend/src/routes/prescriptions.js` |
| Manager: Medicines (inventory) page | `frontend/src/pages/manager/Inventory.jsx` |
| Doctor: choose a resident, then the prescribe form | `frontend/src/pages/doctor/PrescribePick.jsx`, `Prescribe.jsx` |
| Doctor: Stop button for a prescription | `frontend/src/components/StopPrescriptionButton.jsx` |
| Styles (also fixes missing button borders on B's pages) | `frontend/src/pages/medicine.css` |
| **Updated contract** | `API.md` (replace the one in the repo root, see section 5) |

## 1. Add the files

Unzip so `backend/` and `frontend/` merge into your repo root. `API.md` replaces the old one in the repo root.

## 2. Make 4 small edits by hand

**`backend/src/routes/index.js`**: uncomment the two Person C lines:
```js
router.use('/medicines', require('./medicines'));
router.use('/prescriptions', require('./prescriptions'));
```

**`frontend/src/nav.js`**: replace the two commented Person C lines:
```js
manager: [ ... { to: '/manager/medicines', label: 'Medicines' }, ],
doctor:  [ ... { to: '/doctor/prescribe', label: 'Prescribe' }, ],
```

**`frontend/src/App.jsx`**: add the imports:
```jsx
import Inventory from './pages/manager/Inventory';
import PrescribePick from './pages/doctor/PrescribePick';
import Prescribe from './pages/doctor/Prescribe';
```
and the routes (Manager and Doctor sections, inside `<Route element={<Layout />}>`):
```jsx
<Route path="/manager/medicines" element={<ProtectedRoute roles={['manager']}><Inventory /></ProtectedRoute>} />
<Route path="/doctor/prescribe" element={<ProtectedRoute roles={['doctor']}><PrescribePick /></ProtectedRoute>} />
<Route path="/doctor/prescribe/:residentId" element={<ProtectedRoute roles={['doctor']}><Prescribe /></ProtectedRoute>} />
```

**`frontend/src/pages/shared/ResidentDetail.jsx`** (Person B's file, 3 tiny changes):
1. Add the import at the top:
   ```jsx
   import StopPrescriptionButton from '../../components/StopPrescriptionButton';
   ```
2. Inside the `resident.prescriptions.map(...)` block, right after the `From ... ongoing` paragraph, add:
   ```jsx
   {isDoctor && <StopPrescriptionButton prescription={p} onStopped={load} />}
   ```
3. Replace the `{/* Person C: add a "Prescribe" button ... */}` comment with:
   ```jsx
   {isDoctor && resident.is_active && (
     <Link className="btn btn-primary btn-small" to={`/doctor/prescribe/${resident.id}`}
           style={{ display: 'inline-block', marginTop: '0.6rem', textDecoration: 'none' }}>+ Prescribe</Link>
   )}
   ```

## 3. Run

No new packages. `npm run dev` in `backend/` and in `frontend/`, then log in as `manager@medcare.test` (Medicines tab) or `doctor@medcare.test` (Prescribe tab). Password: `Password@123`.

## 4. What was tested

**API** (every status code in `API.md` sections 6 and 7):
- Medicines: list, search, alerts, create with defaults, all validation errors (missing name or stock, negative, decimals, impossible dates like `2026-02-31`, long unit), edit, clearing an expiry date, restock (and 6 kinds of invalid quantity), role checks.
- Prescriptions: read (caregivers only for their own residents), create with unsorted times (stored sorted), 12 kinds of invalid input, unknown and inactive resident or medicine, overlap rules (Dec 1-10, then Dec 11+ is allowed, Dec 5-12 is rejected), and a spoofed `doctor_id` is ignored.
- **Race test:** two identical prescriptions sent at the same moment: one `201`, one `409`, exactly one row saved.
- **End to end with Person A's code:** doctor prescribes (2 tablets per dose), the scheduler creates the dose, the caregiver sees it in Due now and gives it, and stock drops by exactly **2**. Then the doctor stops the prescription: the given dose stays in the history, the pending dose is removed, and it disappears from the caregiver's Due now list.

**Screens** (phone size, real browser): inventory filters and warnings, quick restock, custom restock, add, edit, deactivate and reactivate, blocked deactivation of a medicine in use, the full prescribe flow (presets, extra times, allergy warning, duplicate warning, server error shown in the form), stopping a prescription, and role redirects.

## 5. Where this differs from the old API.md (it is now updated)

1. **Stopping a prescription deletes its pending doses.** The old text left them to be marked missed later, which meant a stopped medicine stayed in the caregiver's "Due now" list and could still be given. Given and missed doses are never deleted.
2. **A medicine used in an active prescription cannot be deactivated** (`409 CONFLICT`). Stop the prescriptions first.
3. **`GET /medicines?include_inactive=true`** (manager only) so deactivated medicines can be found and reactivated.
4. Smaller clarifications: `GET /prescriptions` requires `resident_id`; an end date that is already earlier is kept when stopping; Person B's user-list rules are written down too.

**Tell the team:** replace `API.md` in the repo, because everyone's AI tools read it.

## 6. Things to know

- New prescriptions show up in caregivers' **Due now** within about 5 minutes (Person A's scheduler tops up every 5 minutes). For a live demo, prescribe a time a few minutes ahead.
- The allergy warning on the prescribe form compares the resident's allergy words with the medicine name. It is a **helper, not a safety check**: the allergy is always shown in red at the top of the form.
- Stock is in units. "Units per dose" on a prescription is how much stock is used each time a dose is given.

## 7. Final team checklist (a good demo script)

1. Manager: add a medicine (stock 5, alert at 10) and a new caregiver. Add a resident and assign the caregiver.
2. Doctor: open the resident, tap **+ Prescribe**, pick the medicine, choose a time 2 minutes ahead.
3. Caregiver (new account): wait for the dose in **Due now**, tap **Given**, and see the low-stock warning.
4. Manager: **Medicines** shows low stock, restock it; **Dashboard** shows the dose as given.
5. Let one dose go 30+ minutes late, or press **Not given** with a reason, and show it in the missed list.
6. Doctor: **Stop** the prescription and show it disappearing from the caregiver's list.

## 8. Commit

```bash
git checkout -b person-c/medicines-and-prescriptions
git add .
git commit -m "Add medicines, prescriptions, inventory and prescribe screens; update API.md"
git push -u origin person-c/medicines-and-prescriptions
```
Open a Pull Request and ask a teammate to review it.
