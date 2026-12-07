# Dose history per resident

Shows every dose of one resident (given, missed and pending) with a summary and a day-by-day timeline.

Add this **after Person A, B and C (and the extras) are merged**. It needs Person B's `validate.js` and `ResidentDetail`, and Person A's `utils.js`.

| What | Files |
|---|---|
| New endpoint `GET /api/doses/history` | `backend/src/routes/doseHistory.js` |
| History page (manager and doctor share it) | `frontend/src/pages/shared/DoseHistory.jsx` |
| Styles | `frontend/src/pages/history.css` |
| **Updated contract** | `API.md` (replace the one in the repo root) |

## 1. Add the files

Unzip over your repo root. `API.md` replaces the old one: it now documents the new endpoint (tell the team, their AI tools read it).

## 2. Make 3 small edits by hand

**`backend/src/routes/index.js`**: add one line directly **under** the existing `/doses` line:
```js
router.use('/doses', require('./doses'));
router.use('/doses', require('./doseHistory'));   // <- new
```

**`frontend/src/App.jsx`**: add the import
```jsx
import DoseHistory from './pages/shared/DoseHistory';
```
and these two routes (Manager and Doctor sections, inside `<Route element={<Layout />}>`):
```jsx
<Route path="/manager/residents/:id/history" element={<ProtectedRoute roles={['manager']}><DoseHistory /></ProtectedRoute>} />
<Route path="/doctor/residents/:id/history" element={<ProtectedRoute roles={['doctor']}><DoseHistory /></ProtectedRoute>} />
```

**`frontend/src/pages/shared/ResidentDetail.jsx`** (Person B's file): add this button just **above** the `{isManager && !editing && (` "Change caregiver" block:
```jsx
{!editing && (
  <Link className="btn btn-outline btn-small" to={`${backPath}/${resident.id}/history`}
        style={{ display: 'block', textAlign: 'center', textDecoration: 'none', margin: '0.8rem 0' }}>View dose history</Link>
)}
```

## 3. What you get

- Open any resident and tap **View dose history**.
- Quick ranges (7, 30 or 90 days) or your own dates. The server allows at most 92 days at a time.
- **Summary tiles:** given, missed, pending, and the percentage given. The percentage is given out of given plus missed, so pending doses (not yet due) are not counted against anyone.
- **By medicine:** a small table of given and missed counts for each medicine, handy for the doctor.
- **Timeline** grouped by day. Each given dose shows who gave it and when, and "N min late" when it was 15 or more minutes after the scheduled time. Missed doses show the reason, or "Not given in time (marked automatically)".
- Filter by status (All / Given / Missed / Pending) and **Download CSV** of what is on screen.

## 4. What was tested

**API** (every rule in the new `API.md` section): manager and doctor can read any resident, a caregiver only their own (`403` for others), `401` without a token, `400` for a missing or bad `resident_id`, bad status, impossible date like `2026-02-31`, `from` after `to`, and a range over 92 days (exactly 92 is allowed), `404` for an unknown resident, status filter, single-day range, defaults to the last 7 days, newest first, one resident's doses never appear in another's history, and the existing `/doses/due` and `/doses/missed` still work.

**Screens** (phone size, real browser): opening it from a resident, all three ranges and the numbers matching the data (for example 4 given out of 6 recorded = 67%), the late tag, who gave each dose, status filter, CSV download (header, rows, filtered or all), "From after To" and "over 92 days" messages, an empty period, the back link, the doctor's version, an unknown resident, and role redirects (a doctor opening the manager URL, a caregiver opening a doctor URL). No unexpected console errors.

## 5. Good to know

- "Today" and the default range use your computer's date for the buttons, and the database's date for the API defaults. On a demo laptop, make sure the clock and time zone are right.
- Pending doses for today appear in the history (the scheduler creates them in advance). Doses of a **stopped** prescription that were never given are removed, as described in `API.md`.

## 6. Commit

```bash
git checkout -b extras/dose-history
git add .
git commit -m "Add dose history per resident (endpoint and page)"
git push -u origin extras/dose-history
```
