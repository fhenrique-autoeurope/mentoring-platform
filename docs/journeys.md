# Journeys: mentor and mentee (cards 18 and 19)

The two MVP journeys, step by step, with what is required, where each journey is
"done", and how the UI should recover when something is empty or fails. It is the
product acceptance guide for cards 18 and 19 (merged by the PO into one
"journey guides" card) and it is checked end to end by
`backend/tests/Feature/Journey/JourneyTest.php`.

Run the check:

```sh
cd backend && php artisan test --filter=JourneyTest
```

The test walks the same steps below through the public API only, so it fails when a
user can no longer finish a journey, not when a class or column changes.

## Mentor journey: signup to bookable

| # | Step | Required? | API | Notes |
| --- | --- | --- | --- | --- |
| 1 | Create an account as a mentor | Required | `POST /api/register` with `role=mentor`, IANA `timezone` | Role is fixed at sign-up |
| 2 | Complete the profile | Optional, except the price | `PATCH /api/profile` | `GET /api/profile` returns `missing_fields`; empty is not an error |
| 2a | Set an hourly price | Required to be bookable | `PATCH /api/profile` `hourly_price_cents` | Integer cents; `0` is a free session |
| 2b | Bio, skills, experience, links, avatar | Optional | same | Skills drive search filters |
| 3 | Publish availability | Required (one slot) | `POST /api/me/slots` | 15 min–12 h per slot; future only; no overlap |
| 4 | See the public profile | — | `GET /api/users/{id}/profile` | Mentor profiles are public; `upcoming_slots` shows totals |
| 5 | Appear in search | — | `GET /api/mentors?skill=…` | Needs a price **and** a future open slot |
| 6 | Manage sessions | — | `GET /api/me/bookings`, `DELETE /api/bookings/{id}` | Can cancel the same sessions the mentee sees |

**Completion point:** step 5. The mentor appears in search with at least one bookable
slot, so a mentee can book without further action from the mentor.

**Empty and failure recovery**

- **No slots yet:** `GET /api/mentors` returns `data: []` and
  `available_mentors_total: 0`; the agenda is the next step, not an error.
- **No price:** a profile without `hourly_price_cents` is never listed; `missing_fields`
  names the field so the UI can link straight to it.
- **Slot rules rejected (`422`):** the error names the field and, for an overlap, the
  conflicting slot. The UI keeps the entered times so the mentor can adjust them.
- **Slot is booked or has started (`409`):** it cannot be moved or deleted; the
  recovery is to cancel the booking from the sessions list, which reopens the slot.
- **Rate limit (`429`):** honour `Retry-After` and keep the form filled.

## Mentee journey: signup to session

| # | Step | Required? | API | Notes |
| --- | --- | --- | --- | --- |
| 1 | Create an account as a mentee | Required | `POST /api/register` with `role=mentee` | Role is fixed at sign-up |
| 2 | Complete the profile | Optional | `PATCH /api/profile` | Mentee profiles need a signed-in viewer |
| 3 | Search for a mentor | Required | `GET /api/mentors` | Public; filters `skill`, price range, `from`/`to` |
| 4 | Open a mentor profile | — | `GET /api/users/{id}/profile`, `GET /api/mentors/{id}/slots` | Public; times shown in the mentee's zone by the client |
| 5 | Confirm the booking | Required | `POST /api/bookings` with `Idempotency-Key` | Whole slots, adjacent, at most 3 h; total comes from the API |
| 6 | See the session | Required | `GET /api/bookings` | Includes past and upcoming, `confirmed` or `cancelled` |
| 7 | Cancel if plans change | — | `DELETE /api/bookings/{id}` | Up to 24 h before the start; reopens the slot |

**Information shown before booking:** mentor name, date and time in the mentee's zone,
slot length (15 min–12 h, one whole slot at its published length), and the total price
as `total_price_cents` + `currency` from the API. Clients display that value and never
recompute it (pro rata, half up; 45 min at 33.33/h → 25.00).

**Completion point:** step 6. The session appears in the mentee's list with the
confirmed status, mentor name and total price.

**Empty and failure recovery**

- **No sessions yet:** `GET /api/bookings` returns `data: []` with `meta.total: 0`,
  not an error; show a prompt to find a mentor.
- **No results:** the response echoes the applied `filters` and
  `available_mentors_total`, so the UI can say whether nobody is available
  (`0`) or the filters are too narrow (`> 0` with an empty list).
- **Slot taken meanwhile (`409`):** say the slot is no longer available and return to
  the mentor's slot list; the other slots are untouched.
- **Network retry:** resend the **same** `Idempotency-Key`; the API returns the original
  booking instead of booking twice. After a cancellation, a new key is required.
- **Cancellation too late (`409`):** the session stays confirmed; explain the 24 h rule.
- **Rate limit (`429` on bookings):** honour `Retry-After`.

## MVP limits kept by both journeys

- **No payment:** the price is display-only; the booking is created without any charge.
- **No reviews, notifications or video links:** no step depends on them.
- **One currency:** EUR from `config('marketplace.currency')`; no currency picker.
- **One booking = whole slots of one mentor**, adjacent and at most 3 h. A single slot
  can be 12 h, but a slot longer than 3 h cannot be booked until card 21 decides
  whether to change the cap or the slot length.
- **Times are UTC in the API**; the client converts to the user's time zone.

## Acceptance criteria to check

| Criterion (card 18) | Where |
| --- | --- |
| Journey covers landing page, registration, role, profile, price, agenda, public profile, managing bookings | Steps 1–6; landing page is card 15 |
| Required vs optional steps and a useful first-session completion point | "Required?" column and completion point at step 5 |
| Empty states and failures have a recovery path | "Empty and failure recovery" list |
| Respects no-payment, no-video, no-review, no-notification | "MVP limits" |

| Criterion (card 19) | Where |
| --- | --- |
| Landing page, registration, profile, search, comparison, local-time slots, review, success, session list | Steps 1–6; landing page is card 15 |
| Information needed before booking is defined | "Information shown before booking" |
| No-results, unavailable-slot and empty-bookings recovery | "Empty and failure recovery" |
| Respects MVP exclusions | "MVP limits" |
