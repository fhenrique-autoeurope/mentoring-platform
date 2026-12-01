# Deployment notes

Status: readiness notes, not a finished runbook. `docker-compose.yml` is a
**development** setup only (debug mode, dev servers, ports bound to localhost);
do not use it in production.

## Architecture constraints

- The Vue SPA calls `/api/*` and `/sanctum/*` on **its own origin**; in dev the
  Vite server proxies them to Laravel (`frontend/vite.config.js`).
- Auth is Sanctum **cookie/session** auth (`statefulApi()`), so the browser must
  see the SPA and the API as the same site, with cookies sent on every call.
- Laravel builds absolute URLs (e.g. pagination `links.next`) from the request,
  so it must know the public host/scheme set by the proxy in front of it.

## Options for the proxy / CDN in front of the app

| Option | Layout | Pros | Cons |
|---|---|---|---|
| A. Single origin behind one reverse proxy (recommended) | nginx/Caddy/Traefik serves the built SPA (`npm run build` output) and forwards `/api`, `/sanctum` (and `/up` for health checks) to PHP | Same origin: no CORS, simplest cookies, mirrors dev | You run the proxy |
| B. CDN in front of option A | CDN (e.g. Cloudflare, CloudFront) caches static SPA assets only | Fast static delivery, TLS/DDoS offload | Must **bypass cache** for `/api` and `/sanctum`, forward cookies and `Host`; the CDN/proxy addresses become the trusted proxies |
| C. Split origins | SPA on one host/CDN, API on another | Independent scaling | Needs CORS with credentials, `SESSION_DOMAIN`, stateful domains for both hosts, and `SESSION_SAME_SITE=none` + Secure cookies, which weakens CSRF protection. More ways to break cookie auth. Avoid unless required |

Whichever option is used: terminate TLS at the edge, redirect HTTP to HTTPS,
and have the proxy set `X-Forwarded-For`, `-Host`, `-Port` and `-Proto`
(the app trusts exactly these four headers).

## Trusted proxies (`TRUSTED_PROXIES`)

The per-IP rate limits (see below) key on `$request->ip()`. Laravel only reads
`X-Forwarded-For` from proxies you list, so:

- **Default (empty): no proxy is trusted.** `X-Forwarded-*` headers are ignored
  and the throttles use the TCP peer address. A client cannot spoof its IP.
- **Behind a reverse proxy / load balancer:** set `TRUSTED_PROXIES` to the
  proxy's exact address, e.g. `TRUSTED_PROXIES=10.0.0.5` (comma separated for
  several). Use a CIDR only when the proxies really are a range you control.
  Without it every user shares the proxy's IP and one throttle bucket, and
  generated links use the internal host/scheme.
- **Never set `*` on a public deployment**: any client could then send its own
  `X-Forwarded-For` and bypass the throttles. The private ranges
  (`10.0.0.0/8,172.16.0.0/12,192.168.0.0/16`) are acceptable only when the API
  is reachable solely through your proxy. Always list the CIDRs: Laravel does
  not understand the Symfony keyword `PRIVATE_SUBNETS`.
- **Where to set it:** either a real environment variable or a line in `.env` works (the value is read from `config/trustedproxy.php`, at request time, after `.env` is loaded). In local Docker the entrypoint copies the compose value into `.env`, because `php artisan serve` does not pass compose env vars to the web server.
- **Warning:** the local Docker list (`127.0.0.1,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16`) is for local development only. Never use it in production; set the real proxy address(es) there.
- Trusted headers: `X-Forwarded-For`, `-Host`, `-Port`, `-Proto`. Host/proto/port
  make generated links (pagination) use the public host.
- Local Docker: `docker-compose.yml` sets
  `TRUSTED_PROXIES=127.0.0.1,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16` (the Docker
  bridge ranges) for the backend so the Vite proxy (5173) keeps working. This is
  a local-only value; the production default stays empty (trust none).
- Make sure the backend port is not reachable directly from the internet,
  otherwise a client could still connect from a trusted-range address.

## Smoke check through the Vite proxy (local Docker)

Unit tests call `TrustProxies::at()` directly and cannot see env/.env loading, so check the real stack after changing proxy settings:

```sh
docker compose up -d --force-recreate backend
curl -s 'http://localhost:5173/api/mentors/<id>/slots?per_page=1' | grep -o '"next":"[^"]*"'   # host must be localhost:5173, not backend:8000
```

`links.next` is `null` unless the mentor has 2 or more open slots.

## Rate limits (per instance, in the app)

From `AppServiceProvider` and `LoginRequest`; exceeding a limit returns 429 JSON
with `Retry-After`. Use these to size any additional limit at the edge.

| Limit | Value | Key |
|---|---|---|
| Login requests | 20 / minute | IP (across all emails, stops password spraying) |
| Login lockout | 5 failed attempts, then 429 for up to 60 s | email + IP |
| Register | 10 / hour | IP |
| Public reads (profiles, slots, search) | 60 / minute | IP |
| Booking attempts | 10 / minute | signed-in user |

Counters live in the cache store (`CACHE_STORE`, database by default), so they
are per database, not per web instance.

## Environment variables that matter

Set in the backend environment (`backend/.env.example` lists the local-dev
defaults; those are intentionally not production values).

| Variable | Production guidance |
|---|---|
| `APP_ENV` / `APP_DEBUG` | `production` / `false`. Debug output leaks internals. |
| `APP_KEY` | Generate once (`php artisan key:generate --show`) and keep it secret and stable; changing it invalidates sessions/encrypted data. |
| `APP_URL` | The public URL users open, with scheme, e.g. `https://app.example.com`. Used for generated URLs and CLI contexts. |
| `TRUSTED_PROXIES` | **Set explicitly** to the real proxy IP(s); see the section above. Not `*`. |
| `SANCTUM_STATEFUL_DOMAINS` | Comma-separated `host[:port]` of the SPA origin(s), **no scheme**, e.g. `app.example.com`. Requests from other origins do not get cookie auth. The `.env.example` default only lists localhost values. |
| `SESSION_SECURE_COOKIE` | `true`: the session cookie is only sent over HTTPS. |
| `SESSION_ENCRYPT` | `true` in production (`.env.example` has `false` for local dev). Encrypts session payloads at rest in the session store. |
| `SESSION_SAME_SITE` | Default `lax`: correct for option A, keep it. Only option C needs `none` (see above). |
| `SESSION_HTTP_ONLY` | Default `true`: keep it, so JavaScript cannot read the session cookie. |
| `SESSION_DOMAIN` | Leave unset/`null` for option A. For split origins use the shared parent domain (e.g. `.example.com`). |
| `LOG_CHANNEL` / `LOG_LEVEL` | `.env.example` has the `stack` channel writing a single file (`storage/logs/laravel.log`) at level `debug`. In production use `LOG_LEVEL=warning` (or `error`) and ship logs off the box, e.g. `LOG_CHANNEL=stderr` in containers so the platform collects them. |
| `SESSION_DRIVER`, `DB_*`, `CACHE_STORE`, `QUEUE_CONNECTION` | Default is SQLite + database drivers. SQLite on a persistent volume works for a single instance only; use a server database before scaling out. |

Frontend: a production build has no dev proxy; the proxy in front of the app
replaces `VITE_API_PROXY_TARGET` (a dev-server-only setting).

## Deploy commands

Run in `backend/` on each release, after `composer install --no-dev
--optimize-autoloader`:

```sh
php artisan migrate --force      # apply schema changes non-interactively
php artisan config:cache         # cache config; env() is no longer read afterwards
php artisan route:cache
```

After changing any env value, re-run `php artisan config:cache`. Build the SPA
with `npm ci && npm run build` in `frontend/` and serve its `dist/` output from
the proxy.

SQLite: the database is a single file (in Docker dev, `/data/database.sqlite` on
the `sqlite_data` volume). Put it on a persistent volume, back it up (copy it
while idle, or use `sqlite3 .backup`), and do not run more than one app instance
against it.

## Production checklist

Security baseline (from the security review):

- [ ] `APP_DEBUG=false` and `APP_ENV=production`
- [ ] `APP_KEY` set, secret, stable
- [ ] HTTPS everywhere, HTTP redirected to HTTPS (and HSTS at the edge)
- [ ] `SESSION_SECURE_COOKIE=true`
- [ ] `SESSION_ENCRYPT=true`
- [ ] `TRUSTED_PROXIES` set explicitly to the real proxy address(es); never `*`
- [ ] `APP_URL` set to the public HTTPS URL
- [ ] `SANCTUM_STATEFUL_DOMAINS` set to the public SPA host(s)
- [ ] `LOG_LEVEL` raised from `debug`; logs collected somewhere durable
- [ ] Backend port not reachable from the internet except via the proxy

Verification after deploy:

- [ ] Login works end to end over HTTPS (session cookie has `Secure` and `HttpOnly`, an authenticated `/api` call returns 200)
- [ ] A paginated endpoint returns `links.next` with the public host and `https`
- [ ] Throttling works: repeated failed logins **with the same email** from one client get 429 after 5 attempts (the lockout is per email + IP; different emails only hit the 20/minute IP limit), and two different clients do not share one bucket
- [ ] CDN (if any) does not cache `/api` or `/sanctum`
- [ ] `/up` health check wired to the proxy/orchestrator
- [ ] Database persisted and backed up

Not verified here: no production environment exists yet, so none of the above
has been exercised against a real proxy or CDN.
