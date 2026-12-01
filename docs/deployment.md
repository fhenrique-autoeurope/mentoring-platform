# Deployment notes

## Trusted proxies (`TRUSTED_PROXIES`)

The per-IP rate limits (login, register, public pages) key on `$request->ip()`. Laravel only reads `X-Forwarded-For` from proxies you list, so:

- **Default (empty): no proxy is trusted.** `X-Forwarded-*` headers are ignored and the throttles use the TCP peer address. A client cannot spoof its IP.
- **Behind a reverse proxy / load balancer:** set `TRUSTED_PROXIES` to the proxy's address or CIDR (comma separated), e.g. `TRUSTED_PROXIES=10.0.0.5` or `10.0.0.0/8`. Without it every user shares the proxy's IP and one throttle bucket.
- **Never set `*` on a public deployment**: any client could then send its own `X-Forwarded-For` and bypass the throttles. `PRIVATE_SUBNETS` (all private ranges) is acceptable only when the API is reachable solely through your proxy.
- Trusted headers: `X-Forwarded-For`, `-Host`, `-Port`, `-Proto`. Host/proto/port make generated links (pagination) use the public host.
- Local Docker: `docker-compose.yml` sets `TRUSTED_PROXIES=PRIVATE_SUBNETS` for the backend so the Vite proxy (5173) keeps working.
- Make sure the backend port is not reachable directly from the internet, otherwise a client could still connect from a trusted-range address.
