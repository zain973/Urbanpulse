# UrbanPulse — Citizen-Driven Real-Time Civic Issue Intelligence

Citizens report problems on a live map. Skilled local workers claim and fix them
for a **sponsor-funded reward**. The municipal office sees priorities, hotspots and
payouts in real time.

| Role | Can do |
|---|---|
| **Citizen** | Report issues (GPS/map pin + photo), upvote others' reports, follow status |
| **Worker** | See only jobs matching their skill, near them, and funded; claim (lock) one; submit proof photo; get paid |
| **Admin** | Analytics, hotspots, sponsor budgets, approve/reject flagged payouts, take back stuck jobs |

**Stack:** Flask + SQLite (no ORM) · Pillow · Server-Sent Events · Leaflet map · plain HTML/CSS/JS.

## Run

```bash
pip install -r requirements.txt
python app.py                      # http://127.0.0.1:5000  (DB is created + seeded automatically)
python -m unittest discover -s tests -v    # 22 tests on the business rules
```

| Role | Email | Password |
|---|---|---|
| Admin | admin@urbanpulse.gov | Admin@123 |
| Citizen | citizen@urbanpulse.gov | Citizen@123 |
| Electrician | worker@urbanpulse.gov | Worker@123 |
| Plumber | plumber@urbanpulse.gov | Worker@123 |
| Road repair | roadcrew@urbanpulse.gov | Worker@123 |

Admin registration needs an invite code (`URBANPULSE_ADMIN_CODE`, default `URBANPULSE-ADMIN-2026`).
Delete `urbanpulse.db` to reset the demo data. GPS needs `localhost` or HTTPS
(`URBANPULSE_HTTPS=1 python app.py` + `pip install cryptography` for testing from a phone).
The map, place search and fonts load from public services, so those need internet.

---

## Design decisions — "why is it done this way?"

### 1. Money: escrow instead of "pay at the end"
When a worker **claims** a job, the sponsor's reward is *reserved on that job*. It is paid into the
worker's wallet when the proof photo is verified, and refunded to the sponsor if the worker releases the job.
* The reward shown on the board is a promise, not an estimate: the budget can't run out between claim and payout.
* The budget check is inside the SQL `UPDATE ... WHERE budget_remaining >= reward`, and the claim lock is
  `WHERE status='Reported' AND claimed_by IS NULL`, both in one transaction — two workers can't take the same job or the same last rupees.
* `reward_paid = 0` in the payout query makes paying one job twice impossible. Only an *active* claim can be released or resolved.
* Jobs whose category has no sponsor funding aren't shown as claimable (nobody should work for an unfunded promise); the board tells the worker how many are waiting.

### 2. Who may claim what
* A worker only sees/claims categories matching their profession, within their own service radius.
* "Illegal Construction" is an enforcement matter, so no worker profession can claim it.
* A worker can hold at most 3 jobs — a claim is a public lock, and without a cap one person could lock the board.

### 3. Intelligence layer (`intelligence.py`) — every number is explainable
* **Priority** = the higher of (category default, danger keywords). Category matters: an "Electrical Hazard" is
  dangerous even if the text never says "live wire". Keywords match whole words (`fire` ≠ `fireplace`).
* **Impact score (0–100)** = severity (10–50) + votes (max 30) + waiting time (max 20).
  Votes are capped because sign-up is open; waiting time *raises* urgency so old, neglected issues rise
  instead of being buried by new reports.
* **Hotspots** = single-linkage clustering: open issues within 500 m of each other (directly or through a chain),
  minimum 3 (two may just be duplicates). A fixed grid would split a real cluster that crosses a grid line.
* **Photo verification** is *not* computer vision and says so. It catches the cheapest frauds: junk photos
  (dark/blank/blurry) and re-submitting the citizen's original photo (perceptual hash). Stats are computed on a 256 px
  copy so thresholds don't depend on camera resolution. A flagged photo is never auto-rejected — a human
  admin approves (pay) or rejects (worker retakes the photo, keeps the lock and the escrow).

### 4. Admin powers are limited by the same rules
An admin can't mark a worker-held job "Resolved" (that would skip the proof photo and the payout logic) — the only
override is **take back → Reported**, which refunds the escrow. Resolved issues are final.

### 5. Security
* CSRF token on every POST (header for API calls, hidden field for forms) + `SameSite=Lax` cookies.
* Uploads are trusted by *content*: decoded with Pillow, auto-rotated, metadata (EXIF/GPS) dropped, re-encoded, saved under a random name.
* Passwords hashed (Werkzeug scrypt, min 8 chars); fresh session on every login; random secret key unless `URBANPULSE_SECRET` is set.
* CSV export neutralises spreadsheet-formula injection (`=HYPERLINK(...)` typed into a title).
* Role checks are enforced on the server for every endpoint, not only hidden in the UI.

### 6. Engineering choices
* **SQLite, no ORM** — one file, zero setup; `CHECK` constraints and foreign keys let the DB itself refuse bad states.
* **SSE, not WebSockets** — updates only flow server → browser. Events carry a tiny public summary; each page re-fetches
  what it shows (debounced), so one user's private data is never broadcast to everyone.
* **One SQL query with JOINs** returns an issue with worker names and vote flag (previously 3–4 queries per issue); worker job search uses a bounding-box filter in SQL before exact distance.
* **Plain CSS bars** instead of a chart library for three simple distributions.
* **Browser downsizes photos** before upload (phone photos are 3–10 MB), so the size limit is rarely hit.

## What was removed, and why
| Removed | Reason |
|---|---|
| Role selector on the login form | The account already has a role; the tab could only be wrong |
| "Ward" field | Collected but never used — admins aren't ward-scoped |
| `audit_log` table | Written but there was no way to read it; failed admin sign-ups are now logged to the server log |
| Fake landing stats ("<1s latency", "24/7 uptime") | Unmeasured claims; replaced with real live counts |
| IP-based "approximate location" | Can be a different city; useless for pinning a pothole or choosing a work area |
| In-browser camera widget (getUserMedia + canvas) | The phone's own photo picker already offers the camera (`capture` attribute on worker proof) |
| "Enter coordinates manually" | Nobody knows their coordinates; GPS or a map tap covers it |
| DB migration code | Columns are in the schema; there are no legacy databases to migrate |
| Duplicate seed priority function, duplicated sponsor-lookup SQL, duplicate JS helpers | One implementation each |
| Optional-Pillow fallback | The photo-verification feature depends on it, so it is a real requirement |
| Chart.js + fallback code | Replaced by CSS bars |
| Hard-coded secret key, `0.0.0.0` default bind | Random key; binds to localhost unless `URBANPULSE_HOST` is set |

## Honest limitations
* No rate limiting on login / invite code (the code is logged on failure).
* The photo check can't tell *what* is in a photo, only that it isn't junk or a copy.
  Thresholds (score ≥ 70, brightness, detail) are reasonable defaults, not tuned on real data; a dimly lit night repair may be flagged — costing the admin one click, not the worker their pay.
* Wallet is a ledger balance; there is no withdrawal/bank integration.
* SSE subscribers live in process memory, so run a single server process (use Redis pub/sub to scale out).

## Structure
```
app.py            routes, auth, CSRF, REST API, SSE, escrow/payout logic
database.py       schema (with constraints), demo seed
intelligence.py   priority, impact score, hotspots, photo verification
tests/            business-rule tests
templates/ static/   landing, citizen console, worker board, admin console
```
