# Medicine Management System: Backend (starter)

Express + MySQL API. This starter already has: database connection, login (`POST /api/auth/login`, `GET /api/auth/me`), JWT auth, role checks and the standard error format from `API.md`. Everything else is built on top of it.

## 1. Setup (about 5 minutes)

```bash
# 1. Install dependencies
npm install

# 2. Create the database and seed data (from the folder that has schema.sql)
mysql -u root -p < schema.sql

# 3. Create your own .env
cp .env.example .env        # Windows: copy .env.example .env
#    then edit .env: set DB_PASSWORD and JWT_SECRET
#    Optional: add the WHATSAPP_* values to enable caregiver alerts

# 4. Run
npm run dev                 # auto-restarts when you save a file
```

You should see `Database connected` and `API running at http://localhost:5000/api`.

Check it works: open `http://localhost:5000/api/health` in the browser. You should see `{"status":"ok"}`.

## WhatsApp caregiver alerts

WhatsApp is disabled until `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, and
`WHATSAPP_TEMPLATE_NAME` are configured. Apply the database migration to an existing
database, or use `schema.sql` for a fresh database:

```bash
mysql -u root -p medcare < migrations/001_whatsapp_alerts.sql
```

Create and approve a utility template named `medication_due` in Meta Business Manager.
Managers can then add an opted-in caregiver WhatsApp number under Staff. The scheduler
sends one reminder per due dose and retries failed sends up to three times. Managers can
review delivery results at `/manager/alerts`.

Configure Meta's webhook URL as `https://your-domain.example/api/whatsapp/webhook` and
use the same value as `WHATSAPP_WEBHOOK_VERIFY_TOKEN` for verification.

## 2. Try the login (Postman, Thunder Client or curl)

```bash
curl -X POST http://localhost:5000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"priya@medcare.test","password":"Password@123"}'
```

Copy the `token` from the response, then:

```bash
curl http://localhost:5000/api/auth/me -H "Authorization: Bearer <token>"
```

Seed users (password for all: `Password@123`): `manager@medcare.test`, `doctor@medcare.test`, `priya@medcare.test`, `suresh@medcare.test`.

## 3. Folder layout

```
server.js                  starts the app (checks .env and the database)
src/
  app.js                   Express setup (cors, json, routes, error handler)
  config/db.js             MySQL connection pool  ->  import this to run queries
  middleware/
    auth.js                authenticate + requireRole
    errorHandler.js        turns every error into { error: { code, message } }
  routes/
    index.js               mounts every route file (each person edits their own lines)
    auth.js                login and /me  (done)
  utils/errors.js          badRequest(), forbidden(), conflict(), asyncHandler ...
```

## 4. How to add a route (copy this pattern)

Create `src/routes/medicines.js`, then uncomment its line in `src/routes/index.js`.

```js
const express = require('express');
const pool = require('../config/db');
const { authenticate, requireRole } = require('../middleware/auth');
const { badRequest, notFound, asyncHandler } = require('../utils/errors');

const router = express.Router();

// GET /api/medicines   (any logged-in role)
router.get('/', authenticate, asyncHandler(async (req, res) => {
  const [rows] = await pool.query('SELECT * FROM medicines WHERE is_active = 1');
  res.json(rows);
}));

// POST /api/medicines  (manager only)
router.post('/', authenticate, requireRole('manager'), asyncHandler(async (req, res) => {
  const { name, stock } = req.body;
  if (!name || stock === undefined) throw badRequest('name and stock are required');
  const [result] = await pool.query(
    'INSERT INTO medicines (name, stock) VALUES (?, ?)', [name.trim(), stock]
  );
  const [rows] = await pool.query('SELECT * FROM medicines WHERE id = ?', [result.insertId]);
  res.status(201).json(rows[0]);
}));

module.exports = router;
```

Rules to remember:
- **Always wrap async handlers in `asyncHandler(...)`**, otherwise errors will crash or hang the request.
- **Always use `?` placeholders** in SQL, never string concatenation.
- **Throw errors** (`throw forbidden()`), do not write `res.status(400).json(...)` by hand. The error handler formats them for you.
- `req.user` (id, name, email, role) is available after `authenticate`.
- **Caregiver ownership:** a caregiver must only see their own residents. Add `AND r.caregiver_id = ?` with `req.user.id` in the SQL.
- Field names, URLs and status codes must match `API.md` exactly.

## 5. Who edits what

| Person | Route files to create |
|---|---|
| A | `doses.js`, `dashboard.js`, `src/jobs/doseScheduler.js` (cron). Start the jobs in `server.js` where the comment says. |
| B | `users.js`, `residents.js`, `healthReports.js` |
| C | `medicines.js`, `prescriptions.js` |

## 6. Common problems

| Problem | Fix |
|---|---|
| `Missing JWT_SECRET` | You did not create `.env`. Copy `.env.example` to `.env`. |
| `Cannot connect to MySQL` | Check `DB_USER` / `DB_PASSWORD` in `.env`, and that MySQL is running. |
| `Unknown database 'medcare'` | Run `mysql -u root -p < schema.sql`. |
| `401 UNAUTHORIZED` on a protected route | Missing header. Send `Authorization: Bearer <token>`. |
| CORS error in the browser | Make sure `CORS_ORIGIN` in `.env` matches your React dev URL (default `http://localhost:5173`). |
| `bcrypt` fails to install | Use a current Node LTS (v20 or v22). |
