# Test plan: MVP flows (card 13)

Scope: mentoring marketplace v1. Mentors publish slots with an hourly price, mentees search and book. No payments, no external logins, no video, reviews or notifications. Dates are stored in UTC and shown in each user's own time zone.

**Approach.** Black-box and independent of the developers' tests. Layer 1: automated API suite (`e2e/api_suite.py`, proof in `evidence/`). Layer 2: browser checks of the Vue app (manual now, screenshots as proof; automated browser tests once the booking screens exist). Layer 3: smoke test on main after every merge ([smoke-test.md](smoke-test.md)). A QA acceptance gate on each feature PR uses [acceptance-template.md](acceptance-template.md).

**Status column.** `NOW` = testable on main today (run result in [results-main-478db77.md](results-main-478db77.md)). `WAITING card NN` = needs that card merged. `Auto` = covered by the suite case with that ID; `UI` = browser check.

**Severity scale.** High: blocks a flow, leaks data, loses or double-books a slot. Medium: wrong behaviour users can hit. Low: cosmetic, dev-only, has a workaround.

## 1. Accounts: register, login, logout

| ID | Case | Status | How |
| --- | --- | --- | --- |
| AUTH-01..03 | Register mentor/mentee (201, signed in, email lowercased, no password in body); session restored by `GET /api/user` | NOW | Auto |
| AUTH-04 | Duplicate email, case-insensitive | NOW | Auto |
| AUTH-05..10 | Invalid role, invalid time zone, password < 8, > 72 bytes (ASCII and multibyte), mismatch | NOW | Auto |
| SEC-01 | Mass assignment (`id`, `is_admin`) ignored | NOW | Auto |
| SEC-02 / UI-05 | HTML in names and bios is stored verbatim and escaped in the UI | NOW | Auto + UI |
| AUTH-11..14 | Guest 401; role cannot change (value/null/empty); timezone change incl. legacy alias; email cannot change | NOW | Auto |
| SEC-03, SEC-04 | No CSRF token -> 419; request without SPA origin refused | NOW | Auto |
| AUTH-15, SEC-05 | Login: email case-insensitive; wrong password and unknown email identical; SQL strings rejected | NOW | Auto |
| AUTH-16, 17 | Logout 204; old cookie replay -> 401; guest logout 401 | NOW | Auto |
| UI-01 | Register and login screens: validation messages, show-password, error summary, redirect after login | NOW | UI |
| UI-10 | Keyboard: tab order, Enter submits, focus moves to error summary, labels readable by screen reader | NOW | UI |

## 2. Profiles

| ID | Case | Status | How |
| --- | --- | --- | --- |
| PRF-01..04 | Own profile, `missing_fields`, PATCH partial vs PUT replace, skills lowercased in order | NOW | Auto |
| PRF-05, 06 | Price is JSON integer 0..1,000,000 (string/bool/float/negative/over -> 422); mentee cannot set price | NOW | Auto |
| PRF-07, 08 | URL rules (https avatar, http/https links, no `javascript:`/`data:`), limits (20 skills, 5 links, bio 2000), duplicates | NOW | Auto |
| PRF-09..12 | Public mentor profile (no email); mentee profile hidden from guests with 404 identical to unknown id; bad id 404; guest on own profile 401 | NOW | Auto |
| UI-03, UI-04, UI-06 | Profile edit page, public profile page, not-found page | NOW | UI (screenshots) |

## 3. Availability slots (mentor)

| ID | Case | Status | How |
| --- | --- | --- | --- |
| SLT-01 | Offset in, UTC out, same instant | NOW | Auto |
| SLT-02..05 | Overlap rejected (message names slot), adjacent allowed (end exclusive), same instant in other offset overlaps, overlap is per mentor | NOW | Auto |
| SLT-06, 07 | Limits: whole minutes, future, <= 365 days, 15 min to 12 h, end after start, garbage; exact boundaries accepted | NOW | Auto |
| SLT-08 | PATCH resize; status not settable; empty body; moving onto another slot rejected | NOW | Auto |
| SLT-09, 10 | `/api/me/slots` only own slots; `from` inclusive, `to` exclusive; `per_page` 1..100 | NOW | Auto |
| PERM-01, 02 | Ownership (other mentor 403, unknown 404), mentee 403, guest 401, slot untouched | NOW | Auto |
| SLT-11 | Booked slot or started slot: PATCH/DELETE -> 409 | WAITING card 06 (a booked slot can be forced in the DB for a UI gate) | API |
| PUB-01..03 | Public slot list (open, future, sorted), 404s, `upcoming_slots` max 10 | NOW | Auto |
| UI-AGENDA | Agenda calendar: create, edit, delete, validation errors, booked slots look different and are protected, empty state | WAITING card 10 (PR #10 in gate) | UI |

## 4. Search

| ID | Case | Status | How |
| --- | --- | --- | --- |
| SRC-01 | Only bookable mentors (price set + open future slot) | NOW | Auto |
| SRC-02, 03 | Skill AND filter, case-insensitive; price range inclusive; min > max 422 | NOW | Auto |
| SRC-04 | Invalid query values -> 422 | NOW | Auto |
| SRC-05..07 | Local-day window with offset (Tokyo day = previous UTC date), `from` inclusive / `to` exclusive, past clamped to now | NOW | Auto |
| SRC-08..11 | Empty state info, bio excerpt, 5 slots cap, sort order, no email, LIKE/SQL wildcards literal | NOW | Auto |
| SRC-12 | Price 0 is listed (decision for PM) | NOW | Auto, see DECISION-03 |
| UI-SEARCH | Search screen: filters, empty states, results in the viewer's zone, link to profile | WAITING card 11 | UI |

## 5. Booking, double booking, cancel

All WAITING card 06 (API) and 11/12 (screens); cancel rules also depend on card 21.

| ID | Case | Expected |
| --- | --- | --- |
| BKG-01 | Mentee books an open slot | 201, slot `booked`, visible in both agendas, no longer in search or public list |
| BKG-02 | Double booking: two mentees POST the same slot at the same moment (script with 2 clients released together, repeat 50 times) | exactly one 201, all others 409, database holds one booking |
| BKG-03 | Same mentee, two overlapping slots from different mentors | rule from card 06/21 (allow or 409), consistent |
| BKG-04 | Mentor books; guest books; mentee creates slots | 403 / 401 / 403 |
| BKG-05 | Book a slot that started, was deleted, does not exist, belongs to a mentee id | 409 / 404 / 404 / 404 |
| BKG-06 | Cancel by mentee; by mentor; by a third party (403); cancel twice; cancel after start | frees the slot; rules per card 21 |
| BKG-07 | Booked slot cannot be moved or deleted by its mentor | 409 |
| BKG-08 | Book with a stale page (slot booked by someone else meanwhile) | UI shows a clear 409 message and refreshes |
| BKG-09 | Mentor deletes the slot while a mentee is in the booking dialog | 404 handled in UI |
| UI-SESSIONS | My sessions: upcoming and past, cancel, times in the viewer's zone | WAITING card 12 |

## 6. Time zones (UTC stored, local shown)

| ID | Case | Status | How |
| --- | --- | --- | --- |
| DST-01 | Slot across the next DST change: stored by instant, `duration_minutes` is real elapsed time | NOW | Auto (date computed from the zone rules) |
| DST-02 | Local midnight after the change converted with the new offset | NOW | Auto |
| DST-03 | Slot crossing UTC midnight keeps both dates | NOW | Auto |
| DST-04 | Every instant in API responses ends with `Z` | NOW | Auto |
| UI-04 | Same slots shown in the viewer's zone (UTC-3), incl. the day before when the UTC time is after midnight | NOW | UI (screenshot) |
| TZ-05 | Mentor and mentee in different zones (Lisbon, Sao Paulo, Tokyo, Kolkata +05:30, Kathmandu +05:45): same instant, different wall times, correct on the date line | WAITING card 10/11 (UI); API part NOW | UI |
| TZ-06 | User changes profile time zone: all pages update without logging in again | NOW | UI |
| TZ-07 | DST days in the calendar: spring-forward day (23 h) and fall-back day (25 h, repeated hour) render without gaps, duplicates or shifted slots; creating a slot in the skipped hour is handled | WAITING card 10 | UI |
| TZ-08 | Browser in zone X, profile in zone Y: profile wins, and the UI says which zone it shows | NOW | UI |

## 7. Role permissions

| ID | Case | Status |
| --- | --- | --- |
| PERM-01..02 | Mentor-only endpoints: mentee 403, guest 401; slot ownership | NOW (Auto) |
| PERM-03 | Mentee-only endpoints (booking, my sessions) answer 403 to mentors | WAITING card 06/12 |
| PERM-04 | Direct URL access in the SPA: guest on `/agenda`, `/profile`, mentee on `/agenda`, mentor on mentee pages | NOW for `/profile` and `/agenda` (UI-07), rest WAITING |
| PERM-05 | A mentee cannot read another user's bookings (IDOR) | WAITING card 06 |

## 8. Throttling

| ID | Case | Status |
| --- | --- | --- |
| THR-01 | Login lockout 5 failures per email and IP, correct password blocked while locked, `Retry-After` <= 60, other emails unaffected | NOW (Auto) |
| THR-02 | 20 login requests per IP per minute | NOW (Auto) |
| THR-03 | 10 registrations per IP per hour | NOW (Auto) |
| THR-04, 05 | 60 public reads per IP per minute; 429 body and `Retry-After` | NOW (Auto) |
| THR-06 | Booking endpoint throttle (if card 06 adds one) | WAITING card 06 |
| UI-09 | UI shows the 429 message with retry | NOW (UI) |

## 9. Non-functional and negative checks

| ID | Case | Status |
| --- | --- | --- |
| NF-01 | `docker compose up --build` from a clean clone: both containers healthy, SPA loads, migrations run | NOW (smoke) |
| NF-02 | Restart with `docker compose down` / `up`: data kept; `down -v`: data reset | NOW (smoke, quarterly) |
| NF-03 | No secrets or stack traces in 4xx/5xx bodies (APP_DEBUG is on in dev; check the production config separately) | NOW (partly) |
| NF-04 | Responsive layout at 375 px, 768 px, 1280 px; contrast; keyboard only | WAITING cards 10/11/12 for the new screens |
| NF-05 | Browser matrix: latest Chrome, Firefox, Safari | before release |
| NF-06 | Back/forward, reload on a deep link, two tabs, session expiry (120 min) during a form submit | NOW (UI) partly |

## Open questions for the PM

1. Is a mentor with price 0 (free) allowed? (DECISION-03)
2. Cancellation window and who can cancel what (card 21) so BKG-06 has expected values.
3. Should the registration limit count failed attempts (NOTE-04)?
4. 12-hour or 24-hour time display (NOTE-05)?
