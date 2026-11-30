# mentoring-platform
Mentoring marketplace monorepo: Laravel backend + Vue.js frontend

| Folder | What |
| --- | --- |
| `backend/` | Laravel 13 API (PHP 8.4), SQLite |
| `frontend/` | Vue 3 + Vite dev server |
| `docker-compose.yml` | Runs both for local development |

## Run locally with Docker

Requires Docker Desktop (or any Docker engine with Compose v2).

```sh
docker compose up --build      # first run: builds the PHP image, installs deps, runs migrations
docker compose up              # later runs (add -d to run in the background)
docker compose down            # stop; the database is kept
docker compose down -v         # stop and DELETE the database and node_modules volumes
```

Local URLs:

- Frontend (Vite, hot reload): http://localhost:5173
- Backend (Laravel): http://localhost:8000
- Backend health check: http://localhost:8000/up
- From the frontend, requests to `/api/...` are proxied to the backend, so the Vue app can call `fetch('/api/...')` without CORS setup.

What happens on start:

- `backend` installs Composer packages if `vendor/` is missing, creates `.env` from `.env.example`, generates `APP_KEY`, runs `php artisan migrate`, then serves on port 8000.
- `frontend` runs `npm install` and `npm run dev`. Edits in `frontend/src` reload in the browser.
- The SQLite database is `/data/database.sqlite` in the `sqlite_data` Docker volume, so data survives restarts and `docker compose down`.

Useful commands:

```sh
docker compose exec backend php artisan migrate          # run new migrations
docker compose exec backend php artisan tinker           # Laravel REPL
docker compose exec backend composer require <package>   # add a PHP package
docker compose exec frontend npm install <package>       # add a JS package
docker compose logs -f backend                           # follow logs
```

## Conventions

- Dates are stored in UTC and shown in each user's time zone.
- Login is email + password only (no social/external logins).
