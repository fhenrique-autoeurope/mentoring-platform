# Deployment notes

## Trusted proxies (`TRUSTED_PROXIES`)

The per-IP rate limits (login, register, public pages) key on `$request->ip()`. Laravel only reads `X-Forwarded-For` from proxies you list, so:

- **Default (empty): no proxy is trusted.** `X-Forwarded-*` headers are ignored and the throttles use the TCP peer address. A client cannot spoof its IP.
- **Behind a reverse proxy / load balancer:** set `TRUSTED_PROXIES` to the proxy's address or CIDR (comma separated), e.g. `TRUSTED_PROXIES=10.0.0.5` or `10.0.0.0/8`. Without it every user shares the proxy's IP and one throttle bucket.
- **Never set `*` on a public deployment**: any client could then send its own `X-Forwarded-For` and bypass the throttles. The private ranges (`10.0.0.0/8,172.16.0.0/12,192.168.0.0/16`; note Laravel does not understand the Symfony keyword `PRIVATE_SUBNETS`, list the CIDRs) are acceptable only when the API is reachable solely through your proxy.
- **Where to set it:** either a real environment variable or `.env` works (the value is read from `config/trustedproxy.php`, after `.env` is loaded). In local Docker the entrypoint copies the compose value into `.env`, because `php artisan serve` does not pass compose env vars to the web server.
- Trusted headers: `X-Forwarded-For`, `-Host`, `-Port`, `-Proto`. Host/proto/port make generated links (pagination) use the public host.
- Local Docker: `docker-compose.yml` sets `TRUSTED_PROXIES=127.0.0.1,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16` (the Docker bridge ranges) for the backend so the Vite proxy (5173) keeps working.
- Make sure the backend port is not reachable directly from the internet, otherwise a client could still connect from a trusted-range address.

## Smoke check through the Vite proxy (local Docker)

Unit tests call `TrustProxies::at()` directly and cannot see env/.env loading, so check the real stack after changing proxy settings:

```sh
docker compose up -d --force-recreate backend
curl -s 'http://localhost:5173/api/mentors?per_page=1' | grep -o '"next":"[^"]*"'   # host must be localhost:5173, not backend:8000
```
(`links.next` is `null` with fewer than 2 results; use `/api/mentors/<id>/slots?per_page=1` on a mentor with 2+ slots.)
