# Person A: code drop

Contains everything for Person A's module:

| Part | Files |
|---|---|
| Dose endpoints (`/doses/due`, `/today`, `/:id/give`, `/:id/not-given`, `/missed`) | `backend/src/routes/doses.js` |
| Dashboard summary | `backend/src/routes/dashboard.js` |
| Cron jobs (create daily doses, mark missed) | `backend/src/jobs/doseScheduler.js` |
| React app: login, token, role-based routes, layout | `frontend/` |
| Caregiver screens: Due now (auto-refresh + beep), Today, Given / Not given | `frontend/src/pages/caregiver/`, `frontend/src/components/DoseCard.jsx` |
| Manager dashboard + doctor placeholder | `frontend/src/pages/manager/`, `frontend/src/pages/doctor/` |

## 1. Add the files to the repo

Unzip so the `backend/` and `frontend/` folders merge into your repo root. This only **adds new files**, it does not overwrite anything the others created.

## 2. Make 3 tiny edits by hand (so you don't overwrite teammates' lines)

**`backend/src/routes/index.js`**: uncomment these two lines (they are under "Person A"):
```js
router.use('/doses', require('./doses'));
router.use('/dashboard', require('./dashboard'));
```

**`backend/server.js`**: find the comment `// Person A: start the cron jobs here later` and uncomment the line under it:
```js
require('./src/jobs/doseScheduler').start();
```

## 3. Run it

```bash
# terminal 1: backend (port 5000)
cd backend
npm run dev

# terminal 2: frontend (port 5173)
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173**. On the login page, the dev shortcut buttons fill in the demo accounts (password `Password@123`).

The frontend calls `/api/...` and Vite forwards it to the backend (see `frontend/vite.config.js`), so there are no CORS problems. The backend must be running first.

## 4. See it working (the seed data only has history, so create doses due right now)

```bash
mysql -u root -p medcare -e "
INSERT INTO dose_logs (schedule_id, scheduled_at) VALUES
 (1, NOW() - INTERVAL 5 MINUTE),
 (3, NOW() + INTERVAL 10 MINUTE),
 (4, NOW() - INTERVAL 20 MINUTE);"
```
Log in as `priya@medcare.test`: you should see 3 cards on **Due now**. (When the server starts, the scheduler also creates the rest of today's doses automatically.)

## 5. What was tested

- Give a dose: status becomes `given`, stock drops by `quantity_per_dose`, low-stock warning appears.
- Giving twice returns `409 ALREADY_LOGGED`. Another caregiver's resident returns `403`. Empty stock returns `409 STOCK_EMPTY` and the dose stays `pending` (rollback).
- Two people pressing "Given" at the same moment: exactly one succeeds, stock drops once.
- "Not given" needs a reason and does not change stock.
- Scheduler: overdue doses (30+ minutes) become `missed`; running the create job twice never makes duplicates.
- Browser (phone size): login errors, role redirects (a caregiver opening `/manager` is sent back), refresh keeps the session, logout.

## 6. Decisions worth knowing

- **Top-up job:** besides the daily 00:00 job, doses are also created every 5 minutes (only for upcoming times). Otherwise a prescription a doctor adds at 10:00 would get no doses until midnight.
- **Late doses:** a dose can be given until the minute job marks it `missed` (30 minutes after its time). After that it is final, as `API.md` says.
- **Dashboard:** `dashboard.js` already includes the low-stock and expiring counts, so Person C does not have to write them.

## 7. How Person B and Person C plug in

1. Add the menu link in `frontend/src/nav.js` (the commented lines show where).
2. Add the `<Route>` in `frontend/src/App.jsx` (commented slots for each person).
3. Use the shared helpers: `api` from `src/api.js` (token is attached automatically), `useToast()` for messages, `useAuth()` for the user, and `<ProtectedRoute roles={[...]}>` to restrict a page.

## 8. Commit

```bash
git checkout -b person-a/doses-and-app-shell
git add .
git commit -m "Add dose endpoints, scheduler, dashboard summary and React app shell"
git push -u origin person-a/doses-and-app-shell
```
Then open a Pull Request and ask a teammate to review it.
