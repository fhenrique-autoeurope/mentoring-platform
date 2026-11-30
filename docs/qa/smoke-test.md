# Smoke test (main, after every merge)

Goal: 10 minutes, same steps every time, PASS or FAIL with evidence. Run from a **fresh clone of main** on free host ports (see [README](README.md)). Report to the PM; the Trello card moves to Done only after PASS.

| # | Step | Expected |
| --- | --- | --- |
| 1 | `git clone` main, `docker compose up --build` (private copy on free ports) | both containers up, backend healthy, `GET /up` 200, SPA on `/` renders |
| 2 | Automated suite: `python3 docs/qa/e2e/api_suite.py` | no FAIL except bugs already listed in `bugs.md`; keep the `evidence/<run>` folder |
| 3 | Browser: register a mentor and a mentee (different time zones) | 201, lands signed in, name and role shown |
| 4 | Log out, log in with a wrong then the right password | error message, then Home |
| 5 | Mentor: fill the profile (bio, skills, price) and see it on the public page | saved, public page shows it, no email |
| 6 | Mentor: create a slot (agenda screen once card 10 is on main; API before) | slot listed at the right local time |
| 7 | Mentee: search by skill and by day; open the mentor | mentor found, times in the mentee's zone |
| 8 | The new feature of this merge: its happy path (see the PR and card) | works as the card describes |
| 9 | Earlier features, quick pass: step 3-7 still fine; role guard (mentee on `/agenda` redirected); one 429 (6 wrong logins) | unchanged |
| 10 | Browser console and network: no unexpected 5xx or red errors | clean |

Once booking exists (card 06): add "mentee books the slot, the slot disappears from search, both agendas show it, a second mentee gets a clear conflict message, cancel frees it".

Report format: `Smoke on main <sha>: PASS|FAIL`, one line per failed step with request, expected, actual, and the evidence folder.
