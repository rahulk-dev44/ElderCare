<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/medicare-logo-dark.svg">
  <img src="frontend/public/medicare-logo.png" alt="Medicare" width="240">
</picture>

# Medication management for care homes

Medicare is a mobile-first app for managing medication rounds in an old-age home. Doctors create prescriptions, caregivers record scheduled doses, and managers monitor missed doses and medicine stock.

![A caregiver checks a tablet at a care station, and another caregiver talks with a resident](docs/images/medicare-care-home.png)



## Try the frontend

From the repository root, run:

```bash
cd frontend
npm ci
npm run dev
```

Open the URL Vite prints, usually [http://localhost:5173](http://localhost:5173). Choose **Manager**, **Doctor**, or **Caregiver** under **Explore the demo**. Demo records are shared across roles during the session and reset on refresh.

| Workspace | What you can try |
| --- | --- |
| Caregiver | Find due and overdue doses, view resident details, and record doses as given or missed. |
| Doctor | Review residents, create or stop prescriptions, write health reports, and review missed doses. |
| Manager | Review dose counts and stock alerts, assign caregivers, manage staff, and add or restock medicines. |

The interface includes night mode and an English, Hindi, and Kannada language selector. Some secondary text is still in English.

## Run the backend starter

You’ll need Node.js with npm and a local MySQL server. From the repository root:

```bash
cd backend
npm ci
mysql -u root -p < schema.sql
cp .env.example .env
```

Set your MySQL credentials and a local `JWT_SECRET` in `backend/.env`. Then run `npm run dev` from `backend` and check [the API health endpoint](http://localhost:5000/api/health). If Vite is running on a different origin, set `CORS_ORIGIN` to the frontend URL.

## Integration status

The React frontend calls `POST /api/auth/login` for live sign-in. It defaults to `http://localhost:5000/api` and reads `VITE_API_URL` if set. The Express and MySQL starter registers the health check and authentication routes. Residents, doses, prescriptions, inventory, staff, and report workflows currently use demo data in the browser.

The [API contract](backend/API.md) defines the remaining endpoints, field names, and role permissions. See the [backend README](backend/README.md) for setup details and seeded accounts.
