// Session cancellation rules, in ONE place.
//
// PROVISIONAL: mirrors the backend (docs/api.md, DELETE /api/bookings/{id})
// and may change with the cancellation decision (Trello card 21, awaiting
// sign-off). When it changes, update this file only; the sessions list, the
// "can I cancel?" check and the explanation text all read from here. The API
// stays the source of truth: it answers 409 when the cutoff has passed.

export const CANCELLATION_RULES = Object.freeze({
  /** A session can be cancelled until this many hours before it starts. */
  cutoffHours: 24,
})
