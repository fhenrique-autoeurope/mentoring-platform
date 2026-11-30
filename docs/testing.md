# Testing and coverage

## Thresholds

| Area | Tool | Gate | Where it is set |
|------|------|------|-----------------|
| Backend (Laravel) | PHPUnit + pcov | 80% line coverage (`--min=80`) | `.github/workflows/ci.yml` |
| Frontend (Vue) | Vitest + v8 | 80% statements, branches, functions, lines | `frontend/vite.config.js` (`test.coverage.thresholds`) |

Thresholds are global, not per file. Do not lower them; add tests instead.

## Run locally

### Backend

```bash
cd backend
composer install
cp -n .env.example .env && php artisan key:generate
vendor/bin/pint --test                                  # code style
vendor/bin/phpunit --coverage-text --min=80             # tests + coverage gate (needs pcov or xdebug)
```

### Frontend

```bash
cd frontend
npm ci
npx vitest run            # tests only
npx vitest run --coverage # tests + coverage gate (exits 1 below 80%)
npm run build             # production build
```

Coverage output goes to `frontend/coverage/` (text summary and `lcov`). It is git-ignored.

## How CI enforces this

The workflow `.github/workflows/ci.yml` runs on every pull request to `main` and on pushes to `main`:

1. **Backend job:** Pint check, then PHPUnit with `--min=80`. The job fails if coverage is below 80%.
2. **Frontend job:** `npx vitest run --coverage`, which reads the thresholds in `vite.config.js`, then `npm run build`. The job fails if any threshold is missed.
3. **Security job:** `composer audit --locked` and `npm audit --omit=dev --audit-level=high`.

Coverage reports are uploaded as artifacts (`backend-coverage`, `frontend-coverage`) even when a job fails.

## Verifying the frontend gate

The gate was checked on a scratch copy, not on the PR branch:

- Unmodified frontend: 133 tests passed, exit code 0.
- Same copy plus an untested 400-branch module: 133 tests passed, but coverage fell to 55.9% statements and 50.0% branches, and Vitest printed `does not meet global threshold (80%)` for lines, statements and branches. Exit code 1.

So a drop below 80% fails the job, and a passing run exits 0.

## Writing tests

- Frontend specs live next to the code as `src/**/*.spec.js`. Views and components are mounted with `@vue/test-utils`; the API is stubbed with `fetch` mocks.
- Backend tests live in `backend/tests/` (Feature and Unit). Use the database and factories set up in the existing tests.
- Run the coverage command before you push. CI runs the same commands.
