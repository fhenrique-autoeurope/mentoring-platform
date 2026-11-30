# Results: first full run on main `478db77`

- Date: 2026-11-30. Stack: fresh clone of main, built with `docker compose up --build` on host ports 18000/15173 (the dev stack on 8000/5173 was not touched).
- Automated API suite `e2e/api_suite.py`, run `20261130T115350Z`: **70 PASS, 1 FAIL, 10 BLOCKED** (waiting on cards 06, 10, 11, 12). Full proof: [evidence/20261130T115350Z/](evidence/20261130T115350Z/) (`results.json`, `results.md`, `requests.log` with every request and response).
- The one FAIL is **BUG-01** (see [bugs.md](bugs.md)).
- The developers' own test suites were deliberately **not** used as evidence. For information only: `artisan test` 160/160 and `vitest` 104/104 pass when the default SANCTUM domains are in place.

## UI checks (manual, browser, signed in as a mentee in America/Sao_Paulo)

| ID | Check | Result | Evidence |
| --- | --- | --- | --- |
| UI-01 | Login with a wrong password shows "These credentials do not match our records."; correct password lands on Home showing name and role | PASS | observed in browser (no screenshot) |
| UI-02 | Time-zone note in the footer follows the signed-in user ("America/Sao Paulo (GMT-03:00)"), the browser zone when signed out | PASS | screenshots below |
| UI-03 | Profile edit page: incomplete-profile hint, fields, 420 time zones, the user's zone preselected | PASS | [UI-03](evidence/ui/UI-03-profile-edit-mentee.png) |
| UI-04 | Public mentor profile shows slots converted to the viewer's zone: 13:00Z -> 10:00 (-03:00); 23:30Z Dec 15 -> 20:30 same day (midnight crossing); 2027-03-28 00:30Z (DST day in Lisbon) -> Mar 27 21:30; Jun 9 23:00Z -> 20:00 | PASS | [UI-04](evidence/ui/UI-04-public-profile-timezone.png) |
| UI-05 | XSS: bio `<img src=x onerror=...> <b>bold?</b> <script>` renders as text; no `img`/`script`/`b` element created, page title unchanged | PASS | DOM query in browser |
| UI-06 | Unknown profile id shows "Profile not found" page | PASS | observed |
| UI-07 | `/agenda` as a mentee redirects to Home (role guard) | PASS | observed |
| UI-08 | `/mentors` is a placeholder "not built yet (card 11)" | EXPECTED | [UI-08](evidence/ui/UI-08-find-mentors-placeholder.png) |
| UI-09 | Public profile page while the API answers 429 shows "We could not load this profile - Try again in N seconds" with a retry button | PASS | observed (caused by my own throttle test) |

## Case list of the automated run

| ID | Area | Result | Case | Actual |
|---|---|---|---|---|
| AUTH-01 | auth | PASS | Register mentor returns 201 and signs in; email stored lowercase | 201 {'data': {'id': 1, 'name': 'Ana Mentor', 'email': 'ana@example.com', 'role': 'mentor', 'timezone': 'Europe/Lisbon', 'created_at': '2026-11-30T11:53:51Z'}} |
| AUTH-02 | auth | PASS | Register mentee returns 201 | 201 |
| AUTH-03 | auth | PASS | Session restored by GET /api/user after register | 200 |
| AUTH-04 | auth | PASS | Duplicate email is rejected case-insensitively | 422 {'message': 'The email has already been taken.', 'errors': {'email': ['The email has already been taken.']}} |
| AUTH-05 | auth | PASS | Invalid role rejected | 422 {'message': 'The selected role is invalid.', 'errors': {'role': ['The selected role is invalid.']}} |
| AUTH-06 | auth | PASS | Invalid time zone rejected | 422 {'message': 'The timezone field must be a valid timezone.', 'errors': {'timezone': ['The timezone field must be a valid timezone.']}} |
| AUTH-07 | auth | PASS | Password shorter than 8 rejected | 422 short |
| AUTH-08 | auth | PASS | Password over 72 bytes rejected (80 ASCII chars) | 422 80 bytes |
| AUTH-09 | auth | PASS | Password over 72 BYTES rejected even if under 72 chars (40 x 'é' = 80 bytes) | 422 80 bytes in 40 chars |
| AUTH-10 | auth | PASS | Password mismatch rejected | 422 |
| SEC-01 | security | PASS | Mass assignment: extra id/is_admin ignored on register | 201 {'data': {'id': 3, 'name': 'Mass', 'email': 'mass@example.com', 'role': 'mentee', 'timezone': 'UTC', 'created_at': '2026-11-30T11:53:52Z'}} |
| SEC-02 | security | PASS | HTML in name is accepted/rejected without server error (escaping is the SPA's job, see UI-05) | 201 name echoed as plain JSON string (SPA must escape): {'data': {'id': 4, 'name': '<script>alert(1)</script>', 'email': 'xss@example.com', 'role': 'mentee', 't |
| AUTH-11 | auth | PASS | GET /api/user as guest -> 401 with JSON | 401 |
| AUTH-12 | auth | PASS | Role cannot be changed (value, null, empty all 422) - privilege escalation guard | [422, 422, 422] role=mentee |
| AUTH-13 | auth | PASS | PATCH /api/user changes name and timezone (legacy alias accepted, invalid rejected) | 200 200 422 |
| AUTH-14 | auth | PASS | Email cannot be changed through PATCH /api/user (not in v1) | PATCH 200, email now bia@example.com |
| SEC-03 | security | PASS | POST without CSRF token -> 419 | 419 |
| SEC-04 | security | PASS | Login without SPA Origin/Referer is refused (400 per docs, 419 also acceptable) | 400 {'message': 'Session login is only available to the SPA origin (see SANCTUM_STATEFUL_DOMAINS).'} |
| AUTH-15 | auth | PASS | Login works (email case-insensitive); wrong password and unknown email give identical 422 (no user enumeration) | ok=200 wrong=422 unknown=422 same_msg=True |
| SEC-05 | security | PASS | SQL-injection strings in login email -> 422, never 200/500 | 422 422 |
| AUTH-16 | auth | PASS | Logout -> 204; session unusable afterwards, also when the old cookie is replayed | logout=204 after=401 replayed-cookie=401 |
| AUTH-17 | auth | PASS | Logout as guest -> 401 | 401 |
| PRF-01 | profile | PASS | Own profile exists from registration with missing_fields | ['bio', 'skills', 'experience_level', 'links', 'avatar_url', 'hourly_price_cents'] |
| PRF-02 | profile | PASS | PATCH full profile; skills lowercased in order; missing_fields empty | 200 |
| PRF-03 | profile | PASS | PATCH is partial (other fields kept) | 200 |
| PRF-04 | profile | PASS | PUT replaces: omitted fields cleared | 200 |
| PRF-05 | profile | PASS | Price must be a JSON integer 0..1,000,000 (string/bool/float/negative/over-max -> 422; boundaries OK) | {'string': 422, 'bool': 422, 'float': 422, 'float-int': 422, 'negative': 422, 'too big': 422} boundaries(0,1000000)=[200, 200] |
| PRF-06 | profile | PASS | Mentee cannot set hourly price (422); null is ignored | 422 200 |
| PRF-07 | profile | PASS | Profile validation: https-only URLs, javascript:/data: rejected, size limits, duplicates, bad enum | all 422 |
| PRF-08 | profile | PASS | Bio boundary 2000 ok; HTML/unicode stored verbatim | 2000 chars ok=200; markup stored verbatim (SPA must escape; see UI-05) |
| PRF-09 | profile | PASS | Public mentor profile visible to guests; no email, no missing_fields | 200 |
| PRF-10 | profile | PASS | Mentee profile: guests get 404 identical to unknown id (no probing); signed-in users see it | guest->mentee 404, unknown 404, same body=True, signed-in 200 |
| PRF-11 | profile | PASS | Non-numeric profile id -> 404, not 500 | 404 |
| PRF-12 | profile | PASS | Guest on /api/profile -> 401 | 401 |
| SLT-01 | slots | PASS | Create slot sent with a -03:00 offset is stored as the same instant in UTC | {'data': {'id': 1, 'mentor_id': 1, 'starts_at': '2026-12-14T13:00:00Z', 'ends_at': '2026-12-14T14:30:00Z', 'duration_minutes': 90, 'status': 'open'}} |
| SLT-02 | slots | PASS | Overlapping slot (same mentor) rejected, message names conflicting slot | This overlaps your slot 1 (2026-12-14 13:00 to 2026-12-14 14:30 UTC). |
| SLT-03 | slots | PASS | Adjacent slots allowed (end is exclusive) | 201 |
| SLT-04 | slots | PASS | Same instant in a different offset still overlaps | 422 |
| SLT-05 | slots | PASS | Another mentor may take the same time (overlap is per mentor) | 201 |
| SLT-06 | slots | PASS | Slot validation: no offset, seconds, past, >365d, <15min, >12h, end<=start, garbage | {'no offset': 422, 'seconds': 422, 'past': 422, '366 days': 422, '14 min': 422, '12h01': 422, 'end<start': 422, 'end==start': 422, 'garbage': 422} |
| SLT-07 | slots | PASS | Boundaries accepted: exactly 15 min, exactly 12 h, 364 days ahead | (201, 201, 201) |
| DST-01 | timezone | PASS | Slot spanning the next Lisbon DST change (2027-03-28T01:00:00Z) is stored by instant; duration is real elapsed time | {'data': {'id': 7, 'mentor_id': 1, 'starts_at': '2027-03-28T00:30:00Z', 'ends_at': '2027-03-28T02:00:00Z', 'duration_minutes': 90, 'status': 'open'}} |
| DST-02 | timezone | PASS | Local-midnight slot in Lisbon after the change: UTC value is the local midnight converted with the new offset | {'data': {'id': 8, 'mentor_id': 1, 'starts_at': '2027-03-28T23:00:00Z', 'ends_at': '2027-03-29T00:00:00Z', 'duration_minutes': 60, 'status': 'open'}} |
| DST-03 | timezone | PASS | Slot crossing UTC midnight keeps both days correct | {'data': {'id': 9, 'mentor_id': 1, 'starts_at': '2026-12-23T23:30:00Z', 'ends_at': '2026-12-24T00:30:00Z', 'duration_minutes': 60, 'status': 'open'}} |
| DST-04 | timezone | PASS | API returns every instant in UTC ('Z') regardless of mentor zone or offset sent | 8 slots, non-UTC=[] |
| SLT-08 | slots | PASS | PATCH resizes; cannot set status; empty body and move-onto-another-slot rejected | resize=200 status-set=422 empty=422 move-onto-other=422 |
| PERM-01 | permissions | PASS | Slot ownership (IDOR): other mentor 403, unknown 404, mentee 403, guest 401; slot untouched | (403, 403, 404, 403, 401, 'slot still present=True') |
| PERM-02 | permissions | PASS | Mentor-only endpoints: mentee 403, guest 401 | [403, 403, 401, 401] |
| SLT-09 | slots | PASS | GET /api/me/slots lists only the caller's slots | 9 own slots, no leakage |
| SLT-10 | slots | PASS | Window filter: 'from' inclusive, 'to' exclusive; per_page 1..100 | from inclusive, per_page bounds [422, 422] |
| PUB-01 | slots | PASS | Public slot list: open + future only, earliest first, guest allowed | 200 |
| PUB-02 | slots | PASS | Public slot list for a mentee id / unknown id / non-numeric -> 404 | [404, 404, 404] |
| PUB-03 | slots | PASS | Profile upcoming_slots max 10 | 9 |
| BUG-01 | slots | FAIL | Pagination links use the public host (BUG-01: they expose the internal 'backend:8000' behind the Vite proxy) | links.next=http://backend:8000/api/mentors/1/slots?per_page=1&page=2 expected host localhost:15173 |
| SRC-01 | search | PASS | Search lists bookable mentors only (price set + open future slot); Dee (no price) hidden | ['Ana Mentor', 'Carl Mentor'] |
| SRC-02 | search | PASS | Skill filter: AND semantics, case-insensitive | ok |
| SRC-03 | search | PASS | Price filters inclusive on both ends; min>max -> 422 | ok |
| SRC-04 | search | PASS | Bad query values -> 422 (non-int/negative/float price, >5 skills, per_page 0/51, no-offset date, window >366d, to<from) | {'max_price_cents=abc': 422, 'min_price_cents=-1': 422, 'max_price_cents=2000.5': 422, 'skill=a,b,c,d,e,f': 422, 'per_page=0': 422, 'per_page=51': 422, 'from=20 |
| SRC-05 | search | PASS | Searching 'a day' with the Tokyo local-midnight offset finds a slot that is on the previous UTC date | ['Carl Mentor'] filters.from=2026-12-14T15:00:00Z |
| SRC-06 | search | PASS | Window edges: slot starting exactly at 'from' included; exactly at 'to' excluded | from-inclusive=['Carl Mentor'] to-exclusive=[] |
| SRC-07 | search | PASS | 'from' in the past is clamped to now (no past slots) | 2026-11-30T11:54:00Z |
| SRC-08 | search | PASS | Empty state: filters echoed and available_mentors_total > 0 when nothing matches | {'skills': ['laravel', 'vue'], 'min_price_cents': None, 'max_price_cents': None, 'from': '2026-11-30T11:54:00Z', 'to': None} |
| SRC-09 | search | PASS | bio_excerpt capped at 200 chars + '...'; slots capped at 5; sorted by earliest slot | ok |
| SRC-10 | search | PASS | Search never exposes email | ok |
| SRC-11 | search | PASS | Injection / LIKE wildcards in skill are literal ('%', '_', quote) | ok |
| SRC-12 | search | PASS | DECISION NEEDED: mentor with price 0 becomes listed (free mentor). Documented behaviour: 'price set' includes 0 | ['Dee Mentor', 'Ana Mentor', 'Carl Mentor'] |
| THR-01 | throttle | PASS | Login lockout: 5 failures per email/IP -> 429 with Retry-After <= 60; correct password also blocked; other emails unaffected | [422, 422, 422, 422, 422, 429, 429] correct-pw-while-locked=429 Retry-After=59 other-email=422 msg={'message': 'Too many attempts. Try again in 59 seconds.'} |
| THR-02 | throttle | PASS | Login 20/min per IP across different emails (password spraying) | first 429 at request #21 (docs: 20/min/IP) |
| THR-03 | throttle | PASS | Register 10 per IP per hour | codes=[201, 201, 201, 201, 201, 201, 201, 201, 201, 201, 429, 429] |
| THR-04 | throttle | PASS | Public read endpoints (/api/mentors, profile, slots): 60/min per IP -> 429 | 200s=60 429s=3 |
| THR-05 | throttle | PASS | 429 body is the friendly JSON message and carries Retry-After | 429 58 {'message': 'Too many attempts. Try again in 58 seconds.'} |
| BKG-01 | booking/ui | BLOCKED | Mentee books an open slot -> slot becomes booked, appears in both agendas | not executable on current main |
| BKG-02 | booking/ui | BLOCKED | Double booking: two mentees book the same slot concurrently -> exactly one 201, other 409 | not executable on current main |
| BKG-03 | booking/ui | BLOCKED | Same mentee books two overlapping slots from different mentors | not executable on current main |
| BKG-04 | booking/ui | BLOCKED | Mentor cannot book; mentee cannot create slots; guest cannot book | not executable on current main |
| BKG-05 | booking/ui | BLOCKED | Book a slot that already started / was deleted / is unknown | not executable on current main |
| BKG-06 | booking/ui | BLOCKED | Cancel booking by mentee and by mentor frees the slot; third party gets 403; cancelling twice is idempotent or 409 | not executable on current main |
| BKG-07 | booking/ui | BLOCKED | Booked slot cannot be moved/deleted (409) - needs a booking to exist | not executable on current main |
| UI-AGENDA | booking/ui | BLOCKED | Agenda calendar: slots shown in the mentor's zone across DST and midnight | not executable on current main |
| UI-SEARCH | booking/ui | BLOCKED | Search + booking screens | not executable on current main |
| UI-SESSIONS | booking/ui | BLOCKED | My sessions list and cancel | not executable on current main |
