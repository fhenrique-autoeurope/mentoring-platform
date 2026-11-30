# mentoring-platform
Mentoring marketplace monorepo: Laravel backend + Vue.js frontend

| Folder | What |
| --- | --- |
| `backend/` | Laravel 13 API (PHP 8.4), SQLite, Sanctum |
| `frontend/` | Vue 3 + Vite dev server |
| `docker-compose.yml` | Runs both for local development |

## Run locally with Docker

> The Docker setup is for **local development only**: debug mode is on and both apps run dev servers. Ports are bound to `127.0.0.1`, so they are not reachable from other machines on the network.

Requires Docker Desktop (or any Docker engine with Compose v2).

```sh
docker compose up --build      # first run, and after changing a Dockerfile
docker compose up              # later runs (add -d to run in the background)
docker compose down            # stop; the database and installed packages are kept
```

On **Linux**, run as your own user so files the containers create in `backend/` and `frontend/` belong to you:

```sh
HOST_UID=$(id -u) HOST_GID=$(id -g) docker compose up --build
```

(You can put `HOST_UID=...` and `HOST_GID=...` in a `.env` file next to `docker-compose.yml` instead; that file is git-ignored.) On macOS and Windows the defaults (1000) work.

Local URLs:

- Frontend (Vite, hot reload): http://localhost:5173 (right after start it can return 404 for a second or two while Vite boots; reload the page)
- Backend (Laravel): http://localhost:8000
- Backend health check: http://localhost:8000/up
- API routes (`/api/...`) always answer guests with `401` JSON, whatever the `Accept` header.
- Through the Vite dev server, `/api/...` and `/sanctum/...` are proxied to the backend. The Vue app can call `fetch('/api/...')` and use Sanctum cookie auth (`/sanctum/csrf-cookie`) on one origin, without CORS setup.

## What runs where

- **backend**: `php artisan serve` on port 8000, as a non-root user. On start it:
  1. reinstalls Composer packages only if `composer.lock` changed (packages live in the `backend_vendor` volume),
  2. creates `backend/.env` from `.env.example` if missing and generates `APP_KEY`,
  3. sets `DB_DATABASE=/data/database.sqlite` in `backend/.env`, so web requests, artisan commands and migrations use the same SQLite file,
  4. runs `php artisan migrate`.
- **frontend**: `npm run dev` (Vite) on port 5173, as a non-root user. It starts after the backend is healthy. It runs `npm ci` only if `package-lock.json` changed (packages live in the `frontend_node_modules` volume). Edits in `frontend/src` reload in the browser.

## Data and resets

| Where | What | Survives `down` | Survives `down -v` |
| --- | --- | --- | --- |
| `sqlite_data` volume | SQLite database (`/data/database.sqlite`) | ✓ | — |
| `backend_vendor`, `frontend_node_modules` volumes | Installed PHP and JS packages | ✓ | — (reinstalled from the image) |
| `backend/.env` on your disk | Local config and `APP_KEY` | ✓ | ✓ |

```sh
docker compose exec backend php artisan migrate:fresh   # reset only the database (drops all tables, re-runs migrations)
docker compose down -v                                  # delete the database and package volumes
rm backend/.env                                         # optional: also regenerate .env and APP_KEY on next start
docker compose up --build                               # clean start
```

## Useful commands

```sh
docker compose exec backend php artisan migrate          # run new migrations
docker compose exec backend php artisan tinker           # Laravel REPL
docker compose exec backend composer require <package>   # add a PHP package
docker compose exec frontend npm install <package>       # add a JS package (updates package-lock.json)
docker compose logs -f backend                           # follow logs
```

## Conventions

- Dates are stored in UTC and shown in each user's time zone.
- Login is email + password only (no social/external logins).
