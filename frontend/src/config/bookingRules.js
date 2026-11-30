// Booking rules, in ONE place.
//
// PROVISIONAL: these mirror the backend (docs/api.md "Bookings and sessions")
// and may change with the booking-rules decision (Trello card 21). When they
// change, update this file only; the slot picker and the review step read
// from here. The API stays the source of truth: its 409/422 messages are
// always shown or acted on.

export const BOOKING_RULES = Object.freeze({
  /** Most contiguous time one booking request may cover, in minutes (3 h). */
  maxContiguousMinutes: 3 * 60,
})
