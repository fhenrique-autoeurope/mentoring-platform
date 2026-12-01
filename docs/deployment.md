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
| B. CDN in front of option A | CDN (e.g. Cloudflare, CloudFront) caches static SPA assets only | Fast static delivery, TLS/DDoS offload | Must **bypass cache** for `/api` and `/sanctum`, forward cookies and `Host`; CDN IPs become the trusted proxies |
| C. Split origins | SPA on one host/CDN, API on another | Independent scaling | Needs CORS with credentials, `SESSION_DOMAIN`, stateful domains for both hosts; more ways to break cookie auth. Avoid unless required |

Whichever option is used: terminate TLS at the edge, redirect HTTP to HTTPS,
and have the proxy set `X-Forwarded-For`, `-Host`, `-Port` and `-Proto`
(the app trusts exactly these four headers).

## Environment variables that matter

Set in the backend environment (`backend/.env.example` lists the local-dev
defaults; those are intentionally not production values).

| Variable | Production guidance |
|---|---|
| `APP_ENV` / `APP_DEBUG` | `production` / `false`. Debug output leaks internals. |
| `APP_KEY` | Generate once (`php artisan key:generate --show`) and keep it secret and stable; changing it invalidates sessions/encrypted data. |
| `APP_URL` | The public URL users open, with scheme, e.g. `https://app.example.com`. Used for generated URLs and CLI contexts. |
| `TRUSTED_PROXIES` | Which proxies' `X-Forwarded-*` headers are believed (`backend/bootstrap/app.php`). **Set it explicitly** to the real proxy IP(s)/CIDR(s), comma-separated. `*` trusts any sender and is only acceptable if the backend is reachable **only** through the proxy. Empty trusts none; then Laravel sees the proxy's internal host/scheme, so links and secure-cookie detection are wrong. The in-code default is changing to none (BE's PR, issue #34), so a deployment behind a proxy that does not set this will break URL generation. |
| `SANCTUM_STATEFUL_DOMAINS` | Comma-separated `host[:port]` of the SPA origin(s), **no scheme**, e.g. `app.example.com`. Requests from other origins do not get cookie auth. The `.env.example` default only lists localhost values. |
| `SESSION_SECURE_COOKIE` | `true`: the session cookie is only sent over HTTPS. |
| `SESSION_ENCRYPT` | `true` in production (`.env.example` has `false` for local dev). Encrypts session payloads at rest in the session store. |
| `SESSION_DOMAIN` | Leave unset/`null` for option A. For split origins use the shared parent domain (e.g. `.example.com`). |
| `SESSION_DRIVER`, `DB_*`, `CACHE_STORE`, `QUEUE_CONNECTION` | Default is SQLite + database drivers. SQLite on a persistent volume works for a single instance; use a server database before scaling out. |

Frontend: a production build has no dev proxy; the proxy in front of the app
replaces `VITE_API_PROXY_TARGET` (a dev-server-only setting).

## Production checklist

Security baseline (from the security review):

- [ ] `APP_DEBUG=false` and `APP_ENV=production`
- [ ] `APP_KEY` set, secret, stable
- [ ] HTTPS everywhere, HTTP redirected to HTTPS (and HSTS at the edge)
- [ ] `SESSION_SECURE_COOKIE=true`
- [ ] `SESSION_ENCRYPT=true`
- [ ] `TRUSTED_PROXIES` set explicitly to the real proxy address(es), not `*` unless the backend is only reachable via the proxy
- [ ] `APP_URL` set to the public HTTPS URL
- [ ] `SANCTUM_STATEFUL_DOMAINS` set to the public SPA host(s)

Verification after deploy:

- [ ] Login works end to end over HTTPS (session cookie has `Secure` and `HttpOnly`, an authenticated `/api` call returns 200)
- [ ] A paginated endpoint returns `links.next` with the public host and `https`
- [ ] CDN (if any) does not cache `/api` or `/sanctum`
- [ ] `/up` health check wired to the proxy/orchestrator
- [ ] Database persisted and backed up

Not verified here: no production environment exists yet, so none of the above
has been exercised against a real proxy or CDN. `.env.example` is unchanged on
purpose (local-dev values); BE's proxy PR decides if it changes.
