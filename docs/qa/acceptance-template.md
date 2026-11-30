# QA acceptance: PR comment template

```
## QA acceptance: PR #<n> (card <nn>): PASS | FAIL

Branch `<name>` at `<sha>`, tested on a fresh stack (ports <..>), backend from main `<sha>`.

| # | Acceptance criterion (from the card) | Result | Evidence |
|---|---|---|---|
| 1 | ... | PASS/FAIL | steps, request/response, screenshot path |

### Edge cases
| Case | Result | Evidence |

### Bugs (only on FAIL)
**BUG-n title** (severity)
- Steps: ...
- Expected: ...
- Actual: ...

Verdict: PASS (goes to code review) | FAIL (back to the dev)
```

Rules: validate every criterion of the card description plus the edge cases of the test plan; do not push to the branch; do not merge; a FAIL needs reproducible steps, expected and actual result and severity.
