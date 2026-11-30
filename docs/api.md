# Mentoring Platform API

Base URL in development: the Vite dev server, `http://localhost:5173`. It proxies `/api/*` and `/sanctum/*` to Laravel (`http://localhost:8000`), so the SPA and the API share one origin.

## Conventions

- **Format:** JSON. Send `Accept: application/json`. Successful responses with a body are wrapped in `{"data": ...}`; paginated lists also return `links` and `meta`. Error responses are **not** wrapped (see the table below), and `204` responses have no body.
- **Datetimes:** always UTC, ISO 8601, second precision, with `Z`: `"2026-12-01T09:00:00Z"`. Datetimes you send must include an offset or `Z` (e.g. `2026-12-01T10:00:00+01:00`); the API stores and returns UTC. The SPA converts to the viewer's `timezone` for display.
- **Time zones:** IANA names, e.g. `Europe/Lisbon`. Legacy aliases that browsers still report (`Asia/Calcutta`, `Europe/Kiev`, `US/Eastern`, `Etc/GMT+3`) are accepted and stored as sent.
- **Errors:**

| Status | When | Body |
| --- | --- | --- |
| 400 | Session login/register from an origin that is not the SPA | `{"message": "..."}` |
| 401 | Not signed in (any `Accept` header) | `{"message": "Unauthenticated."}` |
| 403 | Signed in but not allowed (wrong role, not the owner) | `{"message": "..."}` |
| 404 | Not found | `{"message": "..."}` |
| 419 | Missing or wrong CSRF token | `{"message": "CSRF token mismatch."}` |
| 422 | Validation failed | `{"message": "...", "errors": {"field": ["..."]}}` |
| 429 | Rate limit hit (see below); `Retry-After` header = seconds to wait | `{"message": "Too many attempts. Try again in 42 seconds."}` |

## Authentication (Sanctum SPA cookie auth)

Email + password only; no external login providers. Session cookies, no tokens.

1. `GET /sanctum/csrf-cookie` → `204`, sets the `XSRF-TOKEN` cookie.
2. On every `POST`/`PUT`/`PATCH`/`DELETE`, send the cookie value (URL-decoded) in the `X-XSRF-TOKEN` header. Axios does this automatically; with `fetch`, read the cookie and set the header, and use `credentials: 'include'`.
3. Register or log in. The session cookie keeps you signed in.

### User object

Returned only to the user themselves (it contains the email).

```json
{
  "id": 1,
  "name": "Ana Mentor",
  "email": "ana@example.com",
  "role": "mentor",
  "timezone": "Europe/Lisbon",
  "created_at": "2026-11-30T09:47:15Z"
}
```

`role` is `"mentor"` or `"mentee"`. It is chosen at registration and cannot be changed.

### `POST /api/register`

Creates the account and signs it in.

```json
{
  "name": "Ana Mentor",
  "email": "ana@example.com",
  "password": "secret-pass-1",
  "password_confirmation": "secret-pass-1",
  "role": "mentor",
  "timezone": "Europe/Lisbon"
}
```

| Field | Rules |
| --- | --- |
| `name` | required, max 100 |
| `email` | required, valid email, max 255, unique (case-insensitive; stored lowercase) |
| `password` | required, min 8 characters, **max 72 bytes** (bcrypt ignores anything longer; accented letters and symbols take 2–4 bytes), must match `password_confirmation` |
| `role` | required, `mentor` or `mentee` |
| `timezone` | required, IANA time zone (legacy aliases accepted) |

→ `201 {"data": User}`. Errors: `422`; `429` after 10 registrations per IP per hour.

**Email enumeration trade-off:** a taken email returns `422` "The email has already been taken.", which tells a visitor that the address has an account. We keep it because sign-up must tell real users why it failed; the per-IP limit slows bulk probing. Login does not reveal whether an email exists.

### `POST /api/login`

```json
{ "email": "ana@example.com", "password": "secret-pass-1" }
```

→ `200 {"data": User}`.
Wrong email or password → `422` with the error on `email` (same message for both).

Rate limits (`429` + `Retry-After`):
- 5 failed attempts for one email from one IP → locked for 60 seconds.
- 20 login requests per IP per minute, across all emails (stops password spraying).

### `POST /api/logout`

→ `204`. Requires sign-in (`401` otherwise).

### `GET /api/user`

→ `200 {"data": User}`, or `401` when signed out. Use it on app start to restore the session.

### `PATCH /api/user`

Update your own account. All fields optional.

```json
{ "name": "Ana M.", "timezone": "America/Sao_Paulo" }
```

→ `200 {"data": User}`. Any `role` key, even `null` or `""`, → `422` (role cannot be changed). Email and password changes are not in this version.

### Roles

Mentor-only endpoints answer `403` to mentees and the other way round. Each endpoint below states its role.
