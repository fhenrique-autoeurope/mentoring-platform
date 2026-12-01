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
| 409 | Conflict with the current state (e.g. changing a booked slot) | `{"message": "..."}` |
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

## Profiles (card 03)

Every account has a profile from registration on (fields empty until edited). The name and time zone come from the account; change them with `PATCH /api/user`.

### Profile object

```json
{
  "user_id": 1,
  "name": "Ana Mentor",
  "role": "mentor",
  "bio": "Backend developer, 10 years of PHP.",
  "skills": ["laravel", "php", "sql"],
  "experience_level": "senior",
  "links": [{ "label": "GitHub", "url": "https://github.com/ana" }],
  "avatar_url": "https://example.com/ana.png",
  "hourly_price_cents": 4500,
  "currency": "EUR",
  "timezone": "Europe/Lisbon",
  "updated_at": "2026-11-30T10:05:00Z"
}
```

- `skills`: lowercase strings, in the order they were sent.
- `experience_level`: `junior` | `mid` | `senior` | `lead` | `null`.
- `hourly_price_cents`: integer minor units (`4500` = 45.00). Always `null` for mentees. `currency` is `null` for mentees.
- **Currency is provisional:** `"EUR"` comes from config (`MARKETPLACE_CURRENCY`) until the product decision on card 21. Show prices as display-only; no payments in MVP.
- The email is never part of a profile.

### `GET /api/profile` (signed in)

Your own profile, plus `missing_fields`: the empty fields, so the UI can show what is incomplete.

```json
{ "data": { "...": "Profile fields", "missing_fields": ["avatar_url", "hourly_price_cents"] } }
```

Possible values: `bio`, `skills`, `experience_level`, `links`, `avatar_url`, and `hourly_price_cents` (mentors only).

### `PATCH /api/profile` and `PUT /api/profile` (signed in)

- `PATCH` is **partial**: only the fields you send change.
- `PUT` is a **full replacement**: fields you leave out are cleared.
- `null` clears any field. For `skills` and `links`, `null` and `[]` both mean "none".

```json
{
  "bio": "Backend developer, 10 years of PHP.",
  "skills": ["Laravel", "PHP", "SQL"],
  "experience_level": "senior",
  "links": [{ "label": "GitHub", "url": "https://github.com/ana" }],
  "avatar_url": "https://example.com/ana.png",
  "hourly_price_cents": 4500
}
```

| Field | Rules |
| --- | --- |
| `bio` | string, max 2000, nullable |
| `skills` | JSON **array** (a list, not an object), max 20 items; each 1–50 chars, no duplicates (case-insensitive). Replaces the whole list. Nullable |
| `experience_level` | `junior` \| `mid` \| `senior` \| `lead`, nullable |
| `links` | JSON **array** (a list, not an object), max 5, of `{label (max 50), url (http/https, max 255)}`, no other keys. Nullable |
| `avatar_url` | **https** URL only, max 2048, nullable. No file upload in v1 |
| `hourly_price_cents` | **mentors only**: a JSON integer 0–1,000,000 (not `true`, `"4500"` or `4500.0`), nullable. A non-null value from a mentee → `422`; `null` is ignored |

→ `200 {"data": Profile + missing_fields}`. Errors: `401`, `422`.

### `GET /api/users/{id}/profile`

Public profile (no `missing_fields`, no email).

- Mentor profiles: visible to everyone, also signed-out visitors.
- Mentee profiles: signed-in users only. Signed-out visitors get `404 {"message": "Profile not found."}`, exactly like an unknown id, so ids cannot be probed.
- Read-only: never creates data.
- Rate limit: 60 requests per IP per minute → `429`.
- Mentor profiles also include `upcoming_slots`: the next 10 open slots (see Availability), `[]` if none. Like all public slots they carry `total_price_cents` and `currency`.

## Availability slots (card 04)

A slot is a block of free time a mentor offers. Times are stored and returned in UTC; the end is exclusive, so a slot ending at 11:00 and another starting at 11:00 do not overlap. The hourly price comes from the mentor profile; there is no per-slot price (pending card 21).

### Slot object

```json
{
  "id": 12,
  "mentor_id": 1,
  "starts_at": "2026-12-08T13:00:00Z",
  "ends_at": "2026-12-08T14:30:00Z",
  "duration_minutes": 90,
  "status": "open",
  "total_price_cents": 6750,
  "currency": "EUR"
}
```

`total_price_cents` and `currency` appear only on **public** slots (`GET /api/mentors/{id}/slots` and the `slots` in search results), not in the mentor's own agenda (`/api/me/slots`). `total_price_cents` is the pro rata price of this slot, `hourly_price_cents × duration_minutes / 60` in integer cents rounded half up (see Bookings), so the client can show the price before booking and must not recompute it. It is `null` if the mentor has no hourly price. `currency` is the single configured currency (`EUR`).

`status`: `open` | `booked`. `booked` slots have a booking (card 06); cancelling reopens them.

### Rules for creating and moving slots

| Rule | Error |
| --- | --- |
| `starts_at`/`ends_at` are ISO 8601 with an offset or `Z` (`2026-12-08T10:00:00-03:00`, `2026-12-08T13:00Z`) | `422` |
| On a whole minute (no seconds) | `422` |
| Start is in the future, at most 365 days ahead | `422` on `starts_at` |
| End after start; length 15 min to 12 h | `422` on `ends_at` |
| No overlap with any of the mentor's other slots (open or booked) | `422` on `starts_at`, the message names the conflicting slot |
| Booked slots cannot be moved or deleted (cancel the booking instead, card 06) | `409` |
| Slots that have started cannot be moved or deleted | `409` |

The length limits and the 365 days are **provisional** (config `marketplace.slots`) until the booking rules decision (card 21).

### `GET /api/me/slots` (mentor)

The signed-in mentor's own agenda: open and booked. Query: `from`, `to` (ISO 8601 with offset; a slot is included when it starts at or after `from` and before `to`), `status` (`open` | `booked`), `per_page` (1–100, default 50), `page`. Without `from`, only slots starting from now.

```
GET /api/me/slots?from=2026-12-07T00:00:00Z&to=2026-12-14T00:00:00Z
```

```json
{
  "data": [ { "id": 12, "mentor_id": 1, "starts_at": "2026-12-08T13:00:00Z", "ends_at": "2026-12-08T14:30:00Z", "duration_minutes": 90, "status": "open" } ],
  "links": { "first": "...", "last": "...", "prev": null, "next": null },
  "meta": { "current_page": 1, "last_page": 1, "per_page": 50, "total": 1, "from": 1, "to": 1, "path": "...", "links": [] }
}
```

Mentees: `403`. Guests: `401`.

### `POST /api/me/slots` (mentor)

```json
{ "starts_at": "2026-12-08T10:00:00-03:00", "ends_at": "2026-12-08T11:30:00-03:00" }
```

→ `201 {"data": Slot}` (here `starts_at` = `2026-12-08T13:00:00Z`).

### `PATCH /api/me/slots/{id}` (mentor, owner)

Move or resize. Send `starts_at`, `ends_at` or both. `status` cannot be set (`422`).

```json
{ "ends_at": "2026-12-08T12:00:00-03:00" }
```

→ `200 {"data": Slot}`. Not the owner: `403`. Booked or started: `409`. Unknown: `404`.

### `DELETE /api/me/slots/{id}` (mentor, owner)

→ `204`. Not the owner: `403`. Booked or started: `409`. Unknown: `404`.

### `GET /api/mentors/{id}/slots` (public)

A mentor's bookable slots: only `open` slots that have not started, earliest first. Same `from`, `to`, `per_page`, `page` query as above. Paginated like `/api/me/slots`. Not a mentor or unknown id: `404`. Rate limit: 60 requests per IP per minute → `429`.

## Mentor search (card 05)

### `GET /api/mentors` (public)

Finds **bookable** mentors: role mentor, hourly price set, and at least one `open` slot that starts in the window and in the future. Mentors without a price or without open slots are not listed.

| Query | Meaning |
| --- | --- |
| `skill` | Comma-separated, case-insensitive, max 5: `skill=laravel,vue`. A mentor must have **all** of them |
| `min_price_cents`, `max_price_cents` | Inclusive hourly price range: plain digits only, 0–1,000,000, e.g. `4500` (`true`, `45.0`, `1e3`, `+5`, `04500` → `422`); max ≥ min |
| `from`, `to` | ISO 8601 with an offset. Slots that start at or after `from` and before `to`. `from` defaults to now (and is never earlier than now); no `to` = no end. Window at most 366 days. To search "a day" in the user's zone, send that day's local midnight with the user's offset, e.g. `from=2026-12-09T00:00:00+09:00&to=2026-12-10T00:00:00+09:00` |
| `per_page` | 1–50, default 20 |
| `page` | Page number |

Sort: earliest matching slot first, then lower price, then id.

All parameters are read from the **query string**; a request body is ignored.

```json
{
  "data": [
    {
      "user_id": 1,
      "name": "Ana Mentor",
      "bio_excerpt": "Backend developer, 10 years of PHP.",
      "skills": ["laravel", "php"],
      "experience_level": "senior",
      "avatar_url": "https://example.com/ana.png",
      "hourly_price_cents": 4500,
      "currency": "EUR",
      "timezone": "Europe/Lisbon",
      "next_slot_at": "2026-12-08T10:00:00Z",
      "matching_slots_count": 7,
      "slots": [
        { "id": 12, "mentor_id": 1, "starts_at": "2026-12-08T10:00:00Z", "ends_at": "2026-12-08T11:00:00Z", "duration_minutes": 60, "status": "open", "total_price_cents": 4500, "currency": "EUR" }
      ]
    }
  ],
  "links": { "first": "...", "last": "...", "prev": null, "next": null },
  "meta": { "current_page": 1, "last_page": 1, "per_page": 20, "total": 1, "...": "..." },
  "filters": {
    "skills": ["laravel"],
    "min_price_cents": null,
    "max_price_cents": 5000,
    "from": "2026-12-07T08:00:00Z",
    "to": null
  },
  "available_mentors_total": 12
}
```

- `slots`: the first 5 matching slots; `matching_slots_count` counts all of them in the window. For the full list use `GET /api/mentors/{id}/slots` with the same `from`/`to`. Link a result to `GET /api/users/{user_id}/profile`.
- `bio_excerpt`: the first 200 characters of the bio, with `...` when cut.
- **Empty states:** `filters` echoes what was applied (skills lowercased, `from` clamped to now), so the UI can suggest which filter to relax. `available_mentors_total` is the number of bookable mentors with **no** filters: `0` means nobody is available yet; `> 0` with an empty `data` means nothing matches the filters.
- Errors: `422` for invalid query values. Rate limit: 60 requests per IP per minute → `429`.

## Bookings and sessions (card 06)

Booking rules are **provisional**, from the product owner (card 21): one booking covers one or more **whole** slots of a single mentor. The slots must be adjacent (no gap) and total at most **3 contiguous hours**. Each slot becomes its own booking with snapshots of the mentor's hourly rate and the session total at booking time. Free mentors (price `0`) can be booked. No payment is taken.

**Price (provisional, product owner, card 21):** the total is **pro rata**: `total_price_cents = hourly_price_cents × duration_minutes / 60`, computed in integer cents and **rounded half up** (45 min at 33.33/h → 2500, i.e. 25.00). The API returns the hourly rate, the total and `duration_minutes`; clients display `total_price_cents` as sent and must not recompute it. The only currency is `config('marketplace.currency')` (default `EUR`, one value for profiles, search and bookings); each booking stores the currency code it was made in. A single slot can be 12 h long, but one booking is capped at 3 h in total, so slots longer than 3 h cannot be booked yet.

### Booking object

```json
{
  "id": 12,
  "slot_id": 8,
  "mentor_id": 1,
  "mentee_id": 2,
  "starts_at": "2026-12-08T10:00:00Z",
  "ends_at": "2026-12-08T11:00:00Z",
  "duration_minutes": 60,
  "hourly_price_cents": 4500,
  "total_price_cents": 4500,
  "price_cents": 4500,
  "currency": "EUR",
  "status": "confirmed",
  "cancelled_at": null,
  "cancelled_by": null,
  "mentor": { "id": 1, "name": "Ana Mentor" }
}
```

`price_cents` is the same value as `hourly_price_cents`, kept only so existing clients keep working; use `total_price_cents` for what the session costs. `starts_at` and `ends_at` are snapshots taken at booking time; they do not change if the slot is later moved or removed. `status`: `confirmed` | `cancelled`; `cancelled_at` and `cancelled_by` (user id of the participant who cancelled) are `null` until cancellation. A mentee sees `mentor` (id, name); a mentor sees `mentee` (id, name, bio). No email or contact details are exposed. Times are UTC, ISO 8601 with `Z`.

### `POST /api/bookings` (mentee)

```http
Idempotency-Key: 7f3c1e2a-...
Content-Type: application/json

{ "slot_ids": [8, 9] }
```

`Idempotency-Key` is **required** (1–255 characters). `slot_ids` is a non-empty list of distinct slot ids. The write is atomic: either every slot is booked or none is. Replaying the same key returns the original bookings (`201`) instead of booking twice; reusing a key with different slots returns `409`. If the original booking was **cancelled**, replaying its key returns `409` ("use a new Idempotency-Key to book again") instead of a new `201`. Two concurrent requests with the same key create one booking; the second returns the original. Duplicate ids in `slot_ids` are a `422` (error on `slot_ids.N`).

→ `201 {"data": [Booking, ...]}`. Errors:

| Status | When |
| --- | --- |
| `401` / `403` | Guest / mentor |
| `422` | Missing key, invalid `slot_ids`, slots from different mentors, a gap between slots, over 3 hours, or a mentor with no price |
| `404` | An unknown slot id (or a slot that belongs to a non-mentor) |
| `409` | A slot already booked or started, the idempotency key reused for another payload, or a concurrent booking won the race |

Rate limit: 10 requests per mentee per minute → `429` with `Retry-After`.

### `GET /api/bookings` (mentee)

The mentee's own sessions, past and upcoming, earliest first. Query: `from`, `to` (ISO 8601 with offset; a session is included when its slot starts at or after `from` and before `to`), `status` (`confirmed` | `cancelled`), `per_page` (1–100, default 50), `page`. Paginated like `/api/me/slots`. Mentors: `403`. Guests: `401`.

### `GET /api/me/bookings` (mentor)

The bookings on the signed-in mentor's slots, with the mentee's name and bio. Same query parameters and pagination as `GET /api/bookings`. Mentees: `403`. Guests: `401`.

### `DELETE /api/bookings/{id}` (mentee or mentor in the session)

Cancels the session and reopens the slot. Allowed up to 24 hours before the slot starts. The mentee and the mentor may cancel; anyone else gets `403`. Cancelling an already cancelled session is idempotent (`204`). Unknown id: `404`. Cancelling less than 24 hours before the start (or after it started): `409`.

→ `204` with no body.
