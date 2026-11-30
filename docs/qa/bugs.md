# Bugs and findings

Tested on main `478db77` (2026-11-30). Severity: High = blocks a flow or leaks data; Medium = wrong behaviour users can hit; Low = cosmetic, dev-only or easy workaround.

## BUG-01 Pagination `links` and `meta.path` expose the internal host `backend:8000` (Low, Medium once card 11 uses them)

- **Where:** every paginated endpoint (`GET /api/mentors`, `/api/mentors/{id}/slots`, `/api/me/slots`).
- **Steps:** with the stack running, `curl -s 'http://localhost:5173/api/mentors/1/slots?per_page=1' -H 'Accept: application/json'` (needs a mentor with 2 open slots), read `links.next`.
- **Expected:** `http://localhost:5173/api/mentors/1/slots?per_page=1&page=2` (docs/api.md says the base URL is the Vite server, one origin for SPA and API).
- **Actual:** `http://backend:8000/api/mentors/1/slots?per_page=1&page=2`. A browser cannot resolve `backend`, so a SPA that follows `links.next` breaks. Requesting `:8000` directly returns `localhost:8000` links, so the cause is most likely the Vite proxy (`changeOrigin: true` rewrites the Host header that Laravel uses to build URLs).
- **Suggested fix:** the SPA should use `page=N` and ignore `links`; or Laravel should trust `X-Forwarded-Host` (set it in the Vite proxy and configure trusted proxies), or `changeOrigin: false`. Evidence: suite case `BUG-01`.
- **Why it matters:** cards 10/11/12 are about to build lists with "next page".

## FINDING-02 Test setup is fragile: `artisan test` fails (22 tests) when `SANCTUM_STATEFUL_DOMAINS` is not the default (Low, dev experience)

Not a product bug. The developers' tests assume the SPA origin `localhost:5173`; with a different `SANCTUM_STATEFUL_DOMAINS` (needed to run a second stack on other ports) 22 tests answer 400. Suggest forcing `SANCTUM_STATEFUL_DOMAINS` in `phpunit.xml` like the DB settings. Also `docker-compose.yml` cannot change the SPA port through compose env, because `php artisan serve` reads `backend/.env`; document that in the README for people running a second stack.

## DECISION-03 A mentor with price `0` is listed in search (Question for PM, no bug)

`hourly_price_cents: 0` counts as "price set" (suite case SRC-12). If free sessions are not intended, the lower bound should be 1. Related to card 21 (currency/price decision).

## NOTE-04 Registration limit also counts failed attempts (Info)

The limit of 10 registrations per IP per hour counts requests that failed validation or came from a non-SPA origin. By design it protects the endpoint, but a shared office/university IP can lock out real sign-ups. Confirm the limit with the PM before launch.

## NOTE-05 Date format in the SPA is 12-hour English (Info)

Slot times show as `10:00 AM–11:30 AM (GMT-03:00)` while the docs and the `formatRange` comment show 24-hour `09:00–10:00`. Pick one convention (Portuguese users probably expect 24-hour).

## No other defects found

Everything else in the plan that is testable on main passed (70 of 71 executed cases; see results).
