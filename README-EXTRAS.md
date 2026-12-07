# Extras: missed-dose log + doctor home page

Frontend only. **The backend already has everything** (`GET /api/doses/missed`), so there is nothing to change in `backend/`.

Add this **after Person A, B and C are merged** (it reuses A's helpers and tile styles, and B's `people.css`).

| What | Files |
|---|---|
| Missed-dose log (manager and doctor share it) | `frontend/src/pages/shared/MissedDoses.jsx` |
| Styles | `frontend/src/pages/extras.css` |
| Doctor home page (**replaces** the "Coming soon" placeholder) | `frontend/src/pages/doctor/Home.jsx` |

## 1. Add the files

Unzip over your repo root. `doctor/Home.jsx` replaces the old placeholder, which is what you want.

## 2. Make 3 small edits by hand

**`frontend/src/nav.js`**: add one link to each role, after the existing ones:
```js
manager: [ ... { to: '/manager/medicines', label: 'Medicines' }, { to: '/manager/missed', label: 'Missed' }, ],
doctor:  [ ... { to: '/doctor/prescribe', label: 'Prescribe' }, { to: '/doctor/missed', label: 'Missed' }, ],
```

**`frontend/src/App.jsx`**: add the import
```jsx
import MissedDoses from './pages/shared/MissedDoses';
```
and these two routes (Manager and Doctor sections, inside `<Route element={<Layout />}>`):
```jsx
<Route path="/manager/missed" element={<ProtectedRoute roles={['manager']}><MissedDoses /></ProtectedRoute>} />
<Route path="/doctor/missed" element={<ProtectedRoute roles={['doctor']}><MissedDoses /></ProtectedRoute>} />
```

**`frontend/src/pages/manager/Dashboard.jsx`** (optional but nice): add `import { Link } from 'react-router-dom';` at the top, and this line just above `<h3 className="section-title">Home</h3>`:
```jsx
<p style={{ margin: '0.7rem 0 0' }}><Link to="/manager/missed" style={{ color: 'var(--teal)', fontWeight: 600 }}>View the missed-dose log &rarr;</Link></p>
```

## 3. What you get

**Missed-dose log**
- Quick ranges (Today, Last 7 days, Last 30 days) or your own From / To dates, and a resident filter.
- Doses grouped by day, newest first. Each one shows the time, resident (tap to open them), the medicine, and why it was missed:
  - **Not given in time**: the caregiver never marked it and 30 minutes passed.
  - **Caregiver reported**: the caregiver pressed "Not given" and gave a reason.
- **Download CSV** of whatever is on screen (opens in Excel), handy for your report.
- Friendly empty state, and a message if "From" is after "To".

**Doctor home**
- Greeting, tiles (residents, missed in the last 7 days, low-stock medicines, expiring soon), and shortcut buttons.
- "Needs attention": low stock, expiring medicines, residents with no caregiver.
- The 5 latest missed doses with a link to the full log.

## 4. What was tested (phone size, real browser)

- Manager: 5 tabs fit without clipping at 390, 360 and 320 px wide. Dashboard link, all three quick ranges, custom range, resident filter (including a resident with none), a "From after To" error, and the CSV download (correct file name, header and rows, reasons with quotes are escaped properly).
- Doctor: home page content, the Missed log, resident links.
- Roles: a doctor opening `/manager/missed` and a caregiver opening `/doctor/missed` are sent back to their own home. No console errors.

## 5. Good to know

- The log uses your computer's date to work out "today" and "last 7 days". On the shared demo laptop, check the clock is right.
- The 5 tabs are slightly smaller than before (a 3-line CSS rule in `extras.css`) so they all fit on small phones.

## 6. Commit

```bash
git checkout -b extras/missed-log-and-doctor-home
git add .
git commit -m "Add missed-dose log screen and doctor home page"
git push -u origin extras/missed-log-and-doctor-home
```
