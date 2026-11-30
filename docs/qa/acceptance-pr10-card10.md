# QA acceptance: PR #10 (card 10, mentor agenda): PASS

Branch `feat/10-agenda` at `74435c4`, merged locally with main `4724bed` (includes #9), fresh stack from `docker compose up --build` on ports 28000/25173. Browser: signed-in mentors in America/Sao_Paulo, Asia/Kathmandu, Europe/Lisbon; mentee; guest. A booked slot and a started slot were set in the database (no booking UI yet).

| # | Criterion (card 10) | Result | Evidence |
|---|---|---|---|
| 1 | Create, edit, remove future slots | PASS | Add Tue 8 Dec 10:00-11:30 saved; change to 14:00-15:00 saved (`17:00:00Z`); remove asks for confirmation, "Keep it" cancels, "Yes, remove" deletes; focus lands on the form title / "Yes, remove" |
| 2 | Times in the mentor's time zone, stored in UTC | PASS | Sao Paulo 10:00 -> `13:00:00Z`; 23:00 local Thu -> `02:00:00Z` Fri; Kathmandu (+05:45) slot `20:00Z` shown Wed 9 Dec 01:45 AM; same slot in Tokyo 05:00 AM; Lisbon DST day 28 Mar 2027 `00:30Z-02:00Z` shown 12:30 AM-03:00 AM, "1 h 30 min" (real elapsed time) |
| 3 | Validation: end before start, overlaps | PASS | end<start, end=start, overnight without the box, 10 min, 12 h 30, past start, > 365 days, overlap (inside, partial, with a booked slot): all blocked in the form with a field message and the error summary, nothing saved (API count unchanged). Touching slots (11:30 after 11:30) accepted |
| 4 | Booked slots distinct and protected | PASS | Booked slot: amber, "BOOKED", text "A mentee booked this slot, so it cannot be changed or removed here", no Change/Remove ([screenshot](evidence/ui/PR10-agenda-booked-slot.png)). Started slot: "STARTED", no actions. API `PATCH`/`DELETE` on a booked slot -> 409. Stale page: Remove on a slot booked meanwhile shows the 409 message and reloads (see BUG-PR10-1 for the Change path) |
| 5 | Empty state explains how to publish | PASS | "You have not published any free time yet. Mentees can only book times you publish. Add a free slot with a date, a start and an end time..." + "Add your first slot" |

## Edge cases

| Case | Result |
| --- | --- |
| Exactly 15 min, exactly 12 h, 364 days ahead accepted | PASS |
| Slot ending after midnight (Thu 23:00 -> Fri 00:30, and Sunday -> Monday) listed under its start day with "(next day)" | PASS |
| Guest on `/agenda` -> `/login?redirect=/agenda`, back to agenda after login | PASS |
| Mentee on `/agenda` -> Home; no agenda link in the menu | PASS |
| Change time zone link -> profile; after saving, the agenda re-renders in the new zone | PASS |
| Backend down: "We could not load your agenda ... Try again"; add while down shows the error | PASS |
| Keyboard: "Add a slot" opens by Enter, focus moves to the form title; labels present | PASS |
| Overlap check across the week boundary, other mentors' slots not affected | PASS |

## Findings (not blocking, for the dev)

**BUG-PR10-1 (Low): Change-save that hits a 409 does not refresh the week.** Steps: mentor opens Change on an open slot; in another session or in the DB the slot becomes booked; click "Save changes". Expected (per PR text: "the 409 message is shown and the week reloads"): message shown and the week reloaded so the slot shows as BOOKED without Change/Remove. Actual: the message "This slot is booked and cannot be changed or removed." appears but the form stays open and the slot is still listed as OPEN with Change and Remove until the page is reloaded. The API protects the data. Cause: only `confirmDelete` calls `onConflict`; `SlotForm` handles the error alone.

**BUG-PR10-2 (Low): a start time that does not exist (DST gap) gives a misleading message.** Steps: mentor in Europe/Lisbon, Add slot on Sun 28 Mar 2027, start 01:30, end 02:30, submit. Expected: say that 01:30 does not exist that day. Actual: "The end must be after the start. For a slot that ends after midnight, tick 'Ends the next day'." (start 01:30 is moved to 02:30). Start 01:00 with end 01:45 silently becomes 02:00-02:45 (the preview shows it).

**NOTE-PR10-3:** Escape does not close the add/change form (nice to have). Time format is 12-hour English (see NOTE-05 in bugs.md).

Not verified: screen reader, widths below 640 px, the PR's own unit tests (not used on purpose).
