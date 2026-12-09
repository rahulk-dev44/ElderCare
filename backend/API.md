# Medicine Management System: API Contract

This file is the **single source of truth** for the backend API. The frontend and backend must both follow it exactly. If something needs to change, update this file first and tell the team.

- Base URL (development): `http://localhost:5000/api`
- Format: JSON in, JSON out. Always send `Content-Type: application/json`.
- Field names are `snake_case` and match the database columns in `schema.sql`.
- Dates are `YYYY-MM-DD`. Times of day are `HH:MM`. Date-times are `YYYY-MM-DD HH:MM:SS` (server local time).
- Booleans in JSON are `true` / `false`. The database stores them as `1` / `0`, so convert in the API layer.

---

## 1. Conventions

### Authentication
All routes except `POST /auth/login` need this header:

```
Authorization: Bearer <jwt>
```

JWT payload: `{ "id": 3, "role": "caregiver" }`. Token lifetime: 8 hours.

### Roles
| Role | Short description |
|---|---|
| `manager` | Staff, residents, inventory, reports |
| `doctor` | Prescriptions and health reports |
| `caregiver` | Gives medicines to their own residents |

### Success responses
Return the object or array **directly** (no wrapper):

| Action | Status |
|---|---|
| Read | `200` |
| Create | `201` with the created object |
| Update | `200` with the updated object |

### Error responses
Every error uses this shape:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "name is required" } }
```

| Status | `code` | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Missing or invalid field |
| 401 | `UNAUTHORIZED` | No token, bad token, or wrong email/password |
| 403 | `FORBIDDEN` | Role not allowed, or caregiver accessing someone else's resident |
| 404 | `NOT_FOUND` | Record does not exist |
| 409 | `CONFLICT` family | See specific codes below |
| 500 | `SERVER_ERROR` | Unexpected error (never leak SQL errors to the client) |

Specific 409 codes: `EMAIL_EXISTS`, `CAREGIVER_FULL`, `ALREADY_LOGGED`, `STOCK_EMPTY`, `DUPLICATE_PRESCRIPTION`.

### Seed logins (password for all: `Password@123`)
| Email | Role |
|---|---|
| `manager@medcare.test` | manager |
| `doctor@medcare.test` | doctor |
| `priya@medcare.test` | caregiver (residents 1-5) |
| `suresh@medcare.test` | caregiver (residents 6-10) |

---

## 2. Permission summary

| Endpoint group | manager | doctor | caregiver |
|---|:-:|:-:|:-:|
| Auth (login, me) | yes | yes | yes |
| Users (create, list, update) | yes | no | no |
| Residents: list / view | all | all | **own only** |
| Residents: create, update, assign caregiver | yes | no | no |
| Medicines: list / view | yes | yes | yes (read only) |
| Medicines: create, update, restock | yes | no | no |
| Prescriptions: create, stop | no | yes | no |
| Prescriptions: view | yes | yes | own residents |
| Health reports: create | no | yes | no |
| Health reports: view | yes | yes | no |
| Doses: due, today, give, not-given | no | no | yes (own residents) |
| Doses: missed log | yes | yes | no |
| Doses: history of one resident | yes | yes | own residents |
| Dashboard summary | yes | no | no |
| WhatsApp alert history | yes | no | no |

---

## 3. Auth

### POST `/auth/login`
Public.

Request:
```json
{ "email": "priya@medcare.test", "password": "Password@123" }
```
Response `200`:
```json
{
  "token": "eyJhbGciOi...",
  "user": { "id": 3, "name": "Priya Nair", "email": "priya@medcare.test", "role": "caregiver" }
}
```
Errors: `400` missing fields, `401 UNAUTHORIZED` wrong credentials or `is_active = false`. Use the same message for both ("Invalid email or password").

### GET `/auth/me`
Any role. Response `200`:
```json
{ "id": 3, "name": "Priya Nair", "email": "priya@medcare.test", "role": "caregiver" }
```

---

## 4. Users (manager only)

User object (never include `password_hash`):
```json
{ "id": 3, "name": "Priya Nair", "email": "priya@medcare.test", "role": "caregiver", "is_active": true }
```

### GET `/users?role=caregiver`
`role` is optional (`doctor` or `caregiver`; anything else is `400`). Lists doctors and caregivers, **including inactive ones** (so they can be reactivated). Manager accounts are not listed. Response `200`: array of user objects. For caregivers, also include `resident_count` (their **active** residents):
```json
[ { "id": 3, "name": "Priya Nair", "email": "priya@medcare.test", "role": "caregiver", "is_active": true, "resident_count": 5 } ]
```

### POST `/users`
Request (`role` must be `doctor` or `caregiver`; password at least 8 characters):
```json
{ "name": "Anil Das", "email": "anil@medcare.test", "password": "Password@123", "role": "caregiver" }
```
Response `201`: the user object. Errors: `400`, `409 EMAIL_EXISTS`.

### PATCH `/users/:id`
Any of `name`, `is_active`. Response `200`: the user object.
Deactivating a caregiver who still has residents returns `409 CONFLICT` ("Reassign their residents first"). Manager accounts cannot be changed here (`403 FORBIDDEN`).

---

## 5. Residents

Resident object:
```json
{
  "id": 3, "name": "Savitri Bai", "age": 85,
  "details": "Room 103. Hard of hearing, speak clearly.",
  "allergies": "Penicillin",
  "caregiver_id": 3, "caregiver_name": "Priya Nair",
  "is_active": true
}
```

### GET `/residents`
- manager, doctor: all active residents.
- caregiver: **only residents where `caregiver_id` = their id** (filter in the SQL query).

Optional query `?search=sav` (matches name). Response `200`: array of resident objects.

### GET `/residents/:id`
Response `200`: resident object plus current prescriptions:
```json
{
  "id": 3, "name": "Savitri Bai", "age": 85, "details": "...", "allergies": "Penicillin",
  "caregiver_id": 3, "caregiver_name": "Priya Nair", "is_active": true,
  "prescriptions": [
    {
      "id": 5, "medicine_id": 7, "medicine_name": "Levothyroxine 50 mcg",
      "dosage": "50 mcg", "quantity_per_dose": 1, "instructions": "Empty stomach",
      "start_date": "2026-11-01", "end_date": null, "times": ["06:30"]
    }
  ]
}
```
Errors: `404`, `403` (caregiver asking for another caregiver's resident).

### POST `/residents` (manager)
```json
{ "name": "Hari Prasad", "age": 79, "details": "Room 301", "allergies": null, "caregiver_id": 4 }
```
`name` and `age` required (age 18-120). `caregiver_id` optional. Response `201`: resident object. Errors: `400`, `409 CAREGIVER_FULL`.

### PATCH `/residents/:id` (manager)
Any of `name`, `age`, `details`, `allergies`, `is_active`. Response `200`: resident object.

### PUT `/residents/:id/caregiver` (manager)
```json
{ "caregiver_id": 4 }
```
Rules: the user must exist, have role `caregiver` and be active. A caregiver can have **at most 5 active residents**. Otherwise `409 CAREGIVER_FULL`. Response `200`: resident object.

---

## 6. Medicines

Stock is counted in **units** (tablets, capsules...), not boxes.

Medicine object:
```json
{
  "id": 5, "name": "Aspirin 75 mg", "unit": "tablet",
  "stock": 8, "low_stock_limit": 10, "expiry_date": "2027-02-28",
  "is_low_stock": true, "expires_soon": false, "is_active": true
}
```
`is_low_stock` = `stock <= low_stock_limit`. `expires_soon` = expiry within 30 days from today. Both are computed by the API, not stored.

### GET `/medicines`
Any role. Active medicines only. Optional `?search=para`. The **manager** may add `&include_inactive=true` to also list deactivated medicines (so they can be reactivated); for other roles it is ignored. Response `200`: array.

### GET `/medicines/alerts` (manager)
Response `200`:
```json
{ "low_stock": [ { "...medicine object..." } ], "expiring_soon": [ { "...medicine object..." } ] }
```

### POST `/medicines` (manager)
```json
{ "name": "Ibuprofen 400 mg", "unit": "tablet", "stock": 60, "low_stock_limit": 15, "expiry_date": "2027-11-30" }
```
`name` and `stock` required. Response `201`: medicine object.

### PATCH `/medicines/:id` (manager)
Any of `name`, `unit`, `low_stock_limit`, `expiry_date`, `is_active`. Response `200`: medicine object.
(Do not change `stock` here: sending `stock` returns `400`. Use restock so changes are deliberate.)

Deactivating (`is_active: false`) a medicine that is used in an active prescription returns `409 CONFLICT` ("This medicine is used in N active prescription(s). Stop them first.").

### POST `/medicines/:id/restock` (manager)
```json
{ "quantity": 50 }
```
`quantity` must be a positive integer. Adds to the current stock. Response `200`: medicine object.

---

## 7. Prescriptions

Prescription object:
```json
{
  "id": 5, "resident_id": 3, "resident_name": "Savitri Bai",
  "medicine_id": 7, "medicine_name": "Levothyroxine 50 mcg",
  "doctor_id": 2, "doctor_name": "Dr. Rahul Mehta",
  "dosage": "50 mcg", "quantity_per_dose": 1, "instructions": "Empty stomach",
  "start_date": "2026-11-01", "end_date": null,
  "times": ["06:30"], "is_active": true
}
```

### GET `/prescriptions?resident_id=3`
`resident_id` is required (`400` if missing, `404` if the resident does not exist). manager, doctor: any resident. caregiver: only their own residents (`403` otherwise). Active only by default; add `&include_inactive=true` for history. Response `200`: array.

### POST `/prescriptions` (doctor)
```json
{
  "resident_id": 3, "medicine_id": 7,
  "dosage": "50 mcg", "quantity_per_dose": 1, "instructions": "Empty stomach",
  "start_date": "2026-12-01", "end_date": null,
  "times": ["06:30", "18:00"]
}
```
Rules:
- `resident_id`, `medicine_id`, `dosage`, `start_date`, and at least one entry in `times` are required.
- `doctor_id` comes from the JWT, never from the body.
- `end_date`, if given, must not be before `start_date`.
- Insert the prescription and one `schedules` row per time **in one transaction**.
- Reject with `409 DUPLICATE_PRESCRIPTION` if the same resident already has an active prescription for the same medicine with overlapping dates.

Response `201`: prescription object.

### PATCH `/prescriptions/:id/stop` (doctor)
No body. Sets `is_active = false` and `end_date` to today (an earlier end date is kept, and it is never before `start_date`). **All doses of this prescription that are still `pending` are deleted**, so a stopped medicine can no longer be given or show up as "missed". Doses already `given` or `missed` stay as history. Stopping a prescription that is already stopped returns `409 CONFLICT`. Response `200`: prescription object.

---

## 8. Health reports

Health report object:
```json
{ "id": 1, "resident_id": 1, "doctor_id": 2, "doctor_name": "Dr. Rahul Mehta",
  "notes": "Blood sugar stable...", "report_date": "2026-11-25" }
```

### GET `/residents/:id/health-reports` (manager, doctor)
Newest first. Response `200`: array.

### POST `/health-reports` (doctor)
```json
{ "resident_id": 1, "notes": "Blood pressure normal.", "report_date": "2026-12-01" }
```
`report_date` defaults to today. Response `201`: health report object.

---

## 9. Doses (the core flow)

### Dose statuses
| Status | Meaning |
|---|---|
| `pending` | Not given yet |
| `given` | Caregiver confirmed it was given |
| `missed` | Not given. Either the caregiver pressed "Not given", or 30 minutes passed after `scheduled_at` |

Only `pending` doses can be changed. `given` and `missed` are final.

Dose object:
```json
{
  "id": 11, "scheduled_at": "2026-12-01 08:00:00", "status": "pending",
  "resident_id": 1, "resident_name": "Lakshmi Devi", "allergies": null,
  "medicine_name": "Metformin 500 mg", "dosage": "500 mg",
  "quantity_per_dose": 1, "instructions": "After food",
  "given_at": null, "given_by": null, "note": null
}
```

### Background jobs (node-cron, no endpoint)
| Job | When | What |
|---|---|---|
| Create daily doses | Every day 00:00 | Insert a `pending` row for every schedule of every active prescription valid today. Use `INSERT IGNORE` (the `uq_dose` key prevents duplicates). Also run it once on server start. |
| Mark missed | Every minute | `pending` doses with `scheduled_at` older than 30 minutes become `missed` with note `Not given in time`. |

The ready-to-use SQL for both jobs is in the comments at the bottom of `schema.sql`.

### GET `/doses/due` (caregiver)
Their residents' `pending` doses with `scheduled_at <= now + 15 minutes` (includes overdue ones that are not yet missed). Sorted by `scheduled_at`. The frontend polls this every 30-60 seconds.
Response `200`: array of dose objects.

### GET `/doses/today` (caregiver)
All of today's doses for their residents (any status), sorted by `scheduled_at`. Used for the to-do list. Response `200`: array of dose objects.

### PUT `/doses/:id/give` (caregiver)
No body. **Must run in one database transaction:**

1. Lock and load the dose with its prescription: `SELECT ... FOR UPDATE`.
2. Caregiver must own the resident, else `403 FORBIDDEN`.
3. Dose must be `pending`, else `409 ALREADY_LOGGED`.
4. Medicine `stock >= quantity_per_dose`, else rollback and `409 STOCK_EMPTY`.
5. `UPDATE dose_logs SET status='given', given_at=NOW(), given_by=<caregiver id>`.
6. `UPDATE medicines SET stock = stock - quantity_per_dose`.
7. Commit.

Response `200`:
```json
{
  "dose": { "...dose object, status given..." },
  "medicine": { "id": 2, "name": "Metformin 500 mg", "stock": 199, "is_low_stock": false }
}
```
If the new stock is at or below `low_stock_limit`, `is_low_stock` is `true`, so the UI can warn.

### PUT `/doses/:id/not-given` (caregiver)
```json
{ "note": "Resident refused the tablet" }
```
`note` is required (max 255 characters). Sets `status = 'missed'` and saves the note. Same ownership and `ALREADY_LOGGED` rules as give. Stock is **not** changed. Response `200`: dose object.

### GET `/doses/missed?from=2026-11-01&to=2026-12-01&resident_id=1` (manager, doctor)
`from` and `to` default to the last 7 days. `resident_id` is optional. Newest first. Response `200`: array of dose objects (all with `status: "missed"`).

### GET `/doses/history?resident_id=1&from=2026-11-01&to=2026-12-06&status=given` (manager, doctor, caregiver)
Every dose of **one resident**: `given`, `missed` and `pending`, newest first (by `scheduled_at`).

| Query | Required | Rules |
|---|---|---|
| `resident_id` | yes | `400` if missing or not a number, `404` if the resident does not exist |
| `from`, `to` | no | Real dates `YYYY-MM-DD` (both inclusive). Default: the last 7 days (`to` = today, `from` = `to` minus 6 days). `400` if `from` is after `to`, or the range is longer than **92 days** |
| `status` | no | `pending`, `given` or `missed` (anything else is `400`) |

A caregiver may only read the history of **their own** residents (`403` otherwise). Response `200`: array of dose objects, each with one extra field, `given_by_name` (the caregiver's name, or `null` if the dose was not given):
```json
[
  {
    "id": 31, "scheduled_at": "2026-12-06 20:00:00", "status": "given",
    "resident_id": 1, "resident_name": "Lakshmi Devi", "allergies": null,
    "medicine_name": "Metformin 500 mg", "dosage": "500 mg",
    "quantity_per_dose": 1, "instructions": "After food",
    "given_at": "2026-12-06 20:40:00", "given_by": 3, "given_by_name": "Priya Nair", "note": null
  }
]
```

---

## 10. Dashboard (manager)

### GET `/dashboard/summary`
Response `200`:
```json
{
  "residents": 10,
  "caregivers": 2,
  "doses_today": { "total": 18, "given": 7, "pending": 9, "missed": 2 },
  "low_stock_count": 1,
  "expiring_soon_count": 1
}
```

---

## 11. Validation checklist for the backend

- Trim strings, reject empty required fields (`400 VALIDATION_ERROR`).
- Check that IDs exist before using them (`404 NOT_FOUND`).
- Hash passwords with `bcrypt` (10 rounds). Never return `password_hash`.
- Use parameterised queries (`?` placeholders) everywhere. Never build SQL by joining strings.
- Check the role in middleware, and check **ownership** in the query (caregivers only ever see their own residents).
- Deactivate (`is_active = false`) instead of deleting. There are no `DELETE` endpoints.

## 12. Who builds what

| Person | Endpoints |
|---|---|
| **A** | Section 3 (Auth), Section 9 (Doses + cron jobs), Section 10 (Dashboard counts for doses) |
| **B** | Section 4 (Users), Section 5 (Residents), Section 8 (Health reports) |
| **C** | Section 6 (Medicines), Section 7 (Prescriptions), Section 10 (Dashboard stock counts) |

Section 10's `/dashboard/summary` is shared: A writes the endpoint, C supplies the stock counts.
