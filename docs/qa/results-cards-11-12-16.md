# QA results: cards 11, 12, 16 (main b66bded)

Clean stack from main `b66bded` (includes PR #32 and #33). Run date 2026-12-01.

## API suite (docs/qa/e2e/api_suite.py)
83 PASS, 1 FAIL, 3 BLOCKED. Evidence: `evidence/20261201T122027Z/results.md`.
- FAIL: BKG-CAP, duplicate slot id returns 404 instead of 422 (GitHub issue #29). Fix is in PR #39, not yet merged.
- BLOCKED in the API suite: UI-AGENDA, UI-SEARCH, UI-SESSIONS. These are browser checks, covered below with links to the PR comments where they were run.

## Browser smoke
| Card | Check | Result |
| --- | --- | --- |
| 12 | Failed sessions refresh after cancel shows warning with Try again; Try again clears it and the cancelled session appears | PASS |
| 16 | Brand-new mentee: "0 of 1 step done", Find a mentor as Next, Skip for now and return, save essentials, completion "You are all set up… Nothing is booked yet" | PASS |
| 16 | Mentor path (0 → 3 of 3, completion block) | PASS on PR #33 before merge; not repeated on main |
| 12 | Sessions empty state for a new mentee | PASS |

## Browser evidence for the UI cases (links to PR comments)
| Suite case | Where it was run | Link |
| --- | --- | --- |
| UI-AGENDA (mentor agenda, DST and midnight, zone display) | PR #10 acceptance (card 10), incl. DST and midnight cases; retest of the two bugs at 1b2a37a | https://github.com/fhenrique-autoeurope/mentoring-platform/pull/10#issuecomment-7277892269 and https://github.com/fhenrique-autoeurope/mentoring-platform/pull/10#issuecomment-7280768600 |
| UI-SEARCH (search and booking, card 11) | PR #25 acceptance on main: filters, slot picker, review, confirmation, 409 recovery, free session | https://github.com/fhenrique-autoeurope/mentoring-platform/pull/25#issuecomment-7285596940 |
| UI-SEARCH (follow-up: totals, lost response, field errors) | PR #27 acceptance on main | https://github.com/fhenrique-autoeurope/mentoring-platform/pull/27#issuecomment-7285598056 |
| UI-SESSIONS (card 12, cutoff, cancel, empty states) | PR #31 acceptance on main | https://github.com/fhenrique-autoeurope/mentoring-platform/pull/31#issuecomment-7286040967 |
| Card 16 mentor onboarding path | PR #33 acceptance before merge (mentor 0 → 3 of 3, completion block) | https://github.com/fhenrique-autoeurope/mentoring-platform/pull/33#issuecomment-7286533920 |

Note: the mentor onboarding path was not re-verified on merged main; it was checked before merge on #33 (link above). The mentee path was re-verified on main (smoke above).

The `results.md` rows for the three UI cases were edited to point here (the stale "not executable on current main" text); `results.json` is unchanged.

## Notes
- Cards 11, 12, 16 are covered by the same suite and the browser checks in the PR comments (#25, #27, #31, #32, #33).
- Not automated: browser suite. Screen readers and narrow phones are not checked.
