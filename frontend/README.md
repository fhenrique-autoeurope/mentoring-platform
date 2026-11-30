# Frontend (Vue 3 + Vite)

Single-page app for the mentoring marketplace. Run it with the rest of the stack from the repo root (`docker compose up`, see the root README); it is served on http://localhost:5173 and proxies `/api` and `/sanctum` to Laravel.

## Commands

```sh
npm run dev      # Vite dev server (the Docker container runs this)
npm test         # unit tests (Vitest + jsdom)
npm run build    # production build into dist/
```

In Docker: `docker compose exec frontend npm test`.

## Structure

| Path | What |
| --- | --- |
| `src/main.js` | App setup: Pinia, router, global 401 handling |
| `src/router/` | Routes and the auth guard (`requiresAuth`, `guestOnly`, `roles` in route meta) |
| `src/api/client.js` | `fetch` wrapper: Sanctum CSRF cookie, JSON, `ApiError`, `unwrap()` |
| `src/stores/auth.js` | Signed-in user, `login` / `register` / `logout` / `updateUser`, `timeZone` |
| `src/utils/datetime.js` | UTC ⇄ user time zone helpers |
| `src/config/slotRules.js` | Slot length and horizon limits (provisional, single place) |
| `src/composables/` | `useDateTime` (helpers bound to the user's zone), `useAsync` (loading / error / data) |
| `src/components/` | Shared UI: `LocalDateTime`, `LoadingState`, `ErrorState`, `EmptyState` |
| `src/layouts/AppLayout.vue` | Header, navigation, footer with the active time zone |
| `src/views/` | One component per route |

## Conventions

### Dates and time zones

The API stores and returns every instant in UTC (`"2026-12-01T09:00:00Z"`). The UI always shows it in the **active user's time zone**: the IANA zone saved on the user (`user.timezone`), or the browser's zone for guests.

Browsers report some zones by their legacy IANA names (`Asia/Calcutta`, `Europe/Kiev`, `America/Buenos_Aires`). They are valid IANA links: the app sends them unchanged and the API accepts them (`timezone:all_with_bc`).

- Show an instant with `<LocalDateTime :value="slot.starts_at" />`, or a range with `:end="slot.ends_at"`. It renders `<time datetime="…UTC…">` with the local text and zone offset, e.g. `Tue, 1 Dec 2026, 09:00–10:00 (GMT)`.
- In script code, use `useDateTime()` (`formatDateTime`, `formatRange`, …). Do not call `toLocaleString()` or `new Date(...).getHours()`: they use the browser's zone, not the user's.
- For `<input type="datetime-local">`, convert with `toInputValue(utc)` and send `fromInputValue(local)` back to the API (handles DST gaps and overlaps).

### Slot rules (provisional)

Slot length (15 min to 12 h), how far ahead slots can start (365 days) and the default length live in **one file**, `src/config/slotRules.js`. They mirror the backend config `marketplace.slots` and may change with the booking-rules decision (Trello card 21). Change them there only; the agenda form, its hints and checks read from it. The API still validates and its messages are shown.

### API calls

```js
import { api, unwrap } from '../api/client'
const profile = unwrap(await api.get('/api/profile'))
await api.put('/api/profile', { bio })
```

- Requests use `credentials: 'same-origin'`: the Vite proxy (and any production setup that serves the SPA and `/api` from one origin) makes the API same-origin. A deploy with the API on another origin would need `credentials: 'include'` plus CORS and `SANCTUM_STATEFUL_DOMAINS` changes.
- Mutating requests get the CSRF cookie automatically and retry once on `419`.
- Errors are `ApiError` with `status`, `message` (safe to show) and `errors` (Laravel validation, read with `error.fieldError('email')`).
- A `401` on any request while signed in clears the user and opens the login page with `?redirect=` back to the current page.

### Loading, errors and empty lists

Every screen uses the same pattern:

```vue
<script setup>
const { data, loading, error, run } = useAsync(() => api.get('/api/...').then(unwrap))
</script>
<template>
  <LoadingState v-if="loading" />
  <ErrorState v-else-if="error" :error="error" @retry="run" />
  <EmptyState v-else-if="!data.length" title="No slots yet" message="…">…next action…</EmptyState>
  <List v-else :items="data" />
</template>
```

`ErrorState` says that loading failed; `EmptyState` says there is nothing yet and offers a next step. Keep those two distinct.

### Navigation

After each route change, focus moves to `<main>` for keyboard and screen-reader users, the page title becomes `<route title> · Mentoring`, and the scroll position resets.
