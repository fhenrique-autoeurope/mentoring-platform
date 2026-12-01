# QA results: cards 11, 12, 16 (main b66bded)

Clean stack from main `b66bded` (includes PR #32 and #33). Run date 2026-12-01.

## API suite (docs/qa/e2e/api_suite.py)
83 PASS, 1 FAIL, 3 BLOCKED. Evidence: `evidence/20261201T122027Z/results.md`.
- FAIL: BKG-CAP, duplicate slot id returns 404 instead of 422 (GitHub issue #29). Fix is in PR #39, not yet merged.
- BLOCKED: UI-AGENDA, UI-SEARCH, UI-SESSIONS (UI checks, run in the browser below).

## Browser smoke
| Card | Check | Result |
| --- | --- | --- |
| 12 | Failed sessions refresh after cancel shows warning with Try again; Try again clears it and the cancelled session appears | PASS |
| 16 | Brand-new mentee: "0 of 1 step done", Find a mentor as Next, Skip for now and return, save essentials, completion "You are all set up… Nothing is booked yet" | PASS |
| 16 | Mentor path (0 → 3 of 3, completion block) | PASS on PR #33 before merge; not repeated on main |
| 12 | Sessions empty state for a new mentee | PASS |

## Notes
- Cards 11, 12, 16 are covered by the same suite and the browser checks in the PR comments (#25, #27, #31, #32, #33).
- Not automated: browser suite. Screen readers and narrow phones are not checked.
