# MedCare — Issues & Bugs Encountered (with Fixes)

Session log from the WhatsApp-alerts + mobile UI/UX work on ElderCare (Medicine
Management System for an old-age home: Express + MySQL backend, React/Vite frontend,
WhatsApp Cloud API caregiver reminders).

Useful interview format per bug: **Symptom → Investigation → Root cause → Fix → Proof**.

---

## 1. WhatsApp alerts silently failing for every dose 🔴 Critical

- **Symptom:** `alert_logs` showed 10/10 alerts `failed`, error text only `"API access blocked."` — no dose reminder had ever reached a caregiver.
- **Investigation:**
  - Verified everything *except* the payload: `.env` complete; Meta token valid (system-user token, no expiry, correct scopes via `debug_token`); sender number `CONNECTED / GREEN`; template `medication_due` existed (a bogus-template control correctly returned error `132001`).
  - Sent live probes replicating the app payload → Meta returned `(#100) Invalid parameter — "Parameter name is missing or empty"`.
  - Iteratively added guessed `parameter_name`s; Meta revealed the expected names one by one (`{{medicine_details}}`, `{{scheduled_time}}`, `{{care_context}}`, `{{app_url}}`, …). A fully-named payload was accepted (HTTP 200).
- **Root cause:** The `medication_due` template was created in Meta with **named parameters** (`{{caregiver_name}}`, …), but the code sent positional values without `parameter_name`. Meta rejects every such send. Secondary problem: the code stored only `error.message`, discarding Meta's error **code + details** — which is why the DB error was undiagnosable.
- **Fix:** Added `parameter_name` to all six body parameters; thrown errors now include `(#code) message: details` so `alert_logs.last_error` is actionable. Also ruled out a false lead: the stored `+91…` recipient format was *not* the bug (Meta accepts it).
- **Proof:** Live sends accepted by Meta (`wamid.…`, `message_status: accepted`); caregiver confirmed receipt on her real `+91` number; re-verified weeks later still accepted.
- **Files:** `backend/src/services/whatsapp.js` · Commit `6d684f7`

## 2. "Reminder at 5:35 PM" delivered nothing — eligibility chain misunderstanding 🟡

- **Symptom:** Manager set a daily 5:35 PM reminder, waited, received no WhatsApp.
- **Investigation:** Checked DB live — setting was saved (`at_time`, `17:35`), backend healthy, clocks synced. But the only pending doses in the next-12h window belonged to **Suresh**, whose WhatsApp was `null` / opted out; the opted-in caregiver's (Priya) doses that evening were already marked *given*.
- **Root cause:** Not a timing bug — an **eligibility** miss: `pending + due-in-window + opted-in caregiver + WhatsApp number` must all line up. Also discovered the sender is Meta's **test number**, which may only message OTP-verified recipients (max 5), so a new real number must be added in Meta *and* opted in in the app.
- **Fix:** Documented the chain; configured Suresh end-to-end (Meta recipient verification + app opt-in). Next 17:53 run queued and **sent both his dose reminders** (alerts #26/#27, first attempt, `sent`).
- **Lesson:** When "nothing happened", query the data before touching code — the scheduler was correct, the data wasn't eligible.

## 3. Stale-dose burst on backend restart 🟡

- **Symptom:** Restarting the backend fired 8 WhatsApp reminders at once (16:33) for old pending doses.
- **Root cause:** Startup immediately runs the dispatch job, which queues *every* pending due dose — including days-old ones not yet marked missed.
- **Fix/mitigation:** Operational — clear/mark stale pending doses missed before restarting; timing settings (below) now also control the missed window. **Lesson:** background jobs that run on boot need idempotency + stale-data awareness (`INSERT IGNORE` + unique key prevented duplicates, but not the burst).

## 4. App locked to a 640px phone layout on every screen 🟠

- **Symptom:** On desktop the app was a narrow centred column with wasted space; manager/doctor (desktop-heavy roles) got a bottom tab bar.
- **Root cause:** Zero media queries in the active CSS; single 640px content column at all widths.
- **Fix:** Responsive redesign — ≥900px left **sidebar**, content widens to 1060px, tiles 4-up, card/dose lists 2-column ≥1000px; mobile keeps bottom tabs (now with icons). No framework added; vanilla CSS breakpoints on the existing design tokens.

## 5. Mobile bottom tab bar overflow (8 tabs) 🔴

- **Symptom:** Manager bar showed *Dashboard…Handoff* clipped at the right edge; Settings tab pushed off-screen.
- **Root cause:** 8 tabs each `flex:1` but with `white-space: nowrap` labels — flex items refuse to shrink below content size, so the row overflows instead of compressing.
- **Fix:** `min-width: 0` + ellipsis safety; **icon-only tabs ≤600px** (accessible name via `aria-label`), labels return on wider screens. Top bar similarly relieved (sr-only "Language" label on mobile).

## 6. Sidebar footer buttons pushed outside the sidebar 🟠

- **Symptom:** For "Dr. Rahul Mehta", the logout button rendered *outside* the sidebar border (screenshot evidence).
- **Root cause:** Classic flexbox trap — the profile-button wrapper had default `min-width: auto`, so the long name couldn't shrink (ellipsis never engaged), forcing siblings out.
- **Fix:** `min-width: 0` + `flex: 1` down the shrink chain (wrapper → button → name). A second iteration (language selector sharing the controls row) overflowed the same way → gave it its own full-width row. **Lesson:** every flex text element that may ellipsize needs `min-width: 0` on *each* ancestor flex item.

## 7. Invisible profile-popup values on mobile 🟠

- **Symptom:** Profile popup showed labels (Email, Role, Phone…) with **blank values** on the right.
- **Root cause:** CSS inheritance: the popup lives inside the teal `.topbar` (`color: #fff`); detail values didn't set their own colour, so they rendered white on the popup's white surface. Labels were visible only because they set `var(--muted)` explicitly.
- **Fix:** Explicit `color: var(--ink)` on `.profile-pop` (plus `max-height` + internal scroll). **Lesson:** popovers/portals inside coloured chrome must re-declare text colour — inheritance crosses component boundaries silently.

## 8. Language selector sat ~6px lower than sibling header items 🟢

- **Root cause:** Global `label { margin: 0.8rem 0 0.25rem }` (meant for form fields) applied to the header's `<label>`-based select; flex centring centres the *margin box*, shifting the visible control down by half the margin.
- **Fix:** `margin: 0` on `.language-select`. **Lesson:** global element styles leak into components that reuse semantic elements.

## 9. Deep mobile audit findings (proactive fixes) 🟡

A grep-driven sweep for fixed widths, `nowrap`, fixed grids, and tables found:
- Dose-history **table** cells `white-space: nowrap` → sideways page stretch → scrolls inside its card on phones.
- Two-column form grids squeezed at 320px; one stylesheet (`medicine.css`, loaded last) **silently overrode** the mobile collapse defined in `people.css` — a cascade-order bug → explicit ≤560px stacking in the winning file.
- From/To date rows squeezed → stack ≤480px.
- Language `<select>` at 13–15px would trigger **iOS Safari focus-zoom** → bumped to 16px.
- Global guards added: `img { max-width: 100% }`, `body { overflow-x: clip }` (clip, unlike `hidden`, doesn't break `position: sticky`).

## 10. Landing page not configured for mobile 🟡

- **Symptom:** Homepage header overflow on phones; oversized hero type/spacing; cramped sign-in card.
- **Root cause:** Desktop-first layout (1180px column, 1.4rem nav gaps, 200px hero image) with only token mobile rules.
- **Fix:** Compact header (hidden text links, sr-only language label, Sign-in hidden <430px where hero CTA covers it), fluid hero headline (`clamp` with `vw`), full-width flex CTAs, shorter card media, single-column features, trimmed section padding.

## 11. Dashboard "Something went wrong" after `git pull` 🔴

- **Symptom:** Manager dashboard red error banner; everything else looked fine.
- **Investigation:** API returned generic `SERVER_ERROR`; backend log showed `ER_BAD_FIELD_ERROR: Unknown column 's.is_active'`.
- **Root cause:** Pulled `main` code (migrations 006–011 from teammates) against a local DB still at migration 005 — **schema drift**. Code and DB must move together.
- **Fix:** Applied migrations 006→011 locally (inspected first — all additive). Verified `/dashboard/summary`, `/residents`, `/medicines`, `/alerts`, `/settings`, `/users` all 200. **Lesson:** after every pull, check `migrations/` before debugging code.

## 12. "Connection not secure" certificate warning on mobile 🟢 (explained, not a bug)

- **Cause:** Vite `basicSsl()` serves a **self-signed** certificate on the LAN IP so phone cameras (QR scanning via `getUserMedia`) work — browsers require a secure context off-localhost. Encryption works; identity just isn't CA-verified → warning until the user proceeds once.
- **Options:** accept-once on LAN, `localhost` on the dev machine, mkcert for a trusted local CA, or a real domain + Let's Encrypt in production.

## 13. Stale-bundle ghost bugs 🟢

- **Symptom:** "The photo option isn't on the Staff page" — code was committed and served, but the open tab held an old HMR bundle.
- **Lesson:** When behaviour doesn't match the code on disk, hard-refresh / check what the dev server actually transforms before "fixing" non-bugs. (Verified via `curl` of the transformed module.)

## Known limitations (documented, not hidden)

- **Delivery receipts:** Meta webhooks need a public HTTPS URL — on `localhost` alerts stay `sent` in the UI even though phones receive them.
- **Test-number sender:** production needs a real business number in the same WhatsApp Business Account (same approved template; then only the env `WHATSAPP_PHONE_NUMBER_ID` changes — plus per-conversation pricing and new-number daily tiers apply).
- **Translation coverage:** i18n dictionary falls back to English for strings not yet translated (by design — incremental coverage, never broken keys).

---

## Key learnings to quote in an interview

1. **Read the full error, not the summary.** Every WhatsApp diagnosis hinged on Meta's error *code + details* — which the original code was throwing away.
2. **Verify end-to-end with live evidence** (probe the real API, query the DB, watch the timestamp) instead of trusting assumptions — two "bugs" turned out to be data/eligibility and schema drift, not code.
3. **CSS bugs are usually inheritance/cascade/min-width, not values:** white-on-white inherited colour, a global `label` margin, a stylesheet load-order override, flex items refusing to shrink.
4. **Pulling code means pulling schema:** migrations are part of the change; run them before debugging application logic.
5. **Design the failure surface:** queue + retry with backoff, one-alert-per-dose uniqueness, and error text that a future debugger can act on.
