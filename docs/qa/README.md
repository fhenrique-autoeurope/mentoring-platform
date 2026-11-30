# QA (card 13)

| File | What |
| --- | --- |
| [test-plan.md](test-plan.md) | All MVP test cases, each marked **NOW** (testable on main) or **WAITING card NN** |
| [results-main-478db77.md](results-main-478db77.md) | Results of the first full run on main `478db77` (PRs #7 and #8 merged) |
| [bugs.md](bugs.md) | Bugs and findings with steps, expected, actual, severity |
| [smoke-test.md](smoke-test.md) | Short, repeatable smoke checklist run on main after every merge |
| [acceptance-template.md](acceptance-template.md) | Template for the PR comment of the QA acceptance gate |
| `e2e/api_suite.py` | Independent automated API suite (stdlib Python, black box, ignores the developers' tests) |
| `evidence/<run>/` | Proof of each run: `results.json`, `results.md`, full `requests.log`; `evidence/ui/` screenshots |

## Run the automated suite

Needs a stack on free ports (not the dev stack on 8000/5173). From a clean clone of main:

```sh
# private compose copy with other host ports and a stateful domain for the SPA port
sed -e 's/127.0.0.1:8000:8000/127.0.0.1:18000:8000/' -e 's/127.0.0.1:5173:5173/127.0.0.1:15173:5173/' \
    -e 's#mentoring-platform-backend:dev#qa-mp-backend:dev#' -e 's#mentoring-platform-frontend:dev#qa-mp-frontend:dev#' \
    docker-compose.yml > docker-compose.qa.yml
docker compose -p qamp -f docker-compose.qa.yml up --build -d
# artisan serve reads backend/.env (not compose env): allow the SPA port
sed -i.bak 's/^SANCTUM_STATEFUL_DOMAINS=.*/SANCTUM_STATEFUL_DOMAINS=localhost:15173,127.0.0.1:15173/' backend/.env
docker compose -p qamp -f docker-compose.qa.yml restart backend

export QA_BASE=http://localhost:15173
export QA_RESET_CMD='docker compose -p qamp -f docker-compose.qa.yml exec -T backend sh -c "php artisan migrate:fresh --force >/dev/null && php artisan cache:clear >/dev/null"'
export QA_THROTTLE_RESET_CMD='docker compose -p qamp -f docker-compose.qa.yml exec -T backend php artisan cache:clear'
python3 docs/qa/e2e/api_suite.py        # exit code 1 if a case fails
```

The suite wipes the QA database several times (the 10 registrations per hour and login lockout limits would otherwise leak between phases). Never point it at a stack with data you care about.
