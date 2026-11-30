// Availability slot rules, in ONE place.
//
// PROVISIONAL: these mirror the backend config `marketplace.slots`
// (backend/config/marketplace.php, docs/api.md "Availability slots") and may
// change with the booking-rules decision (Trello card 21). When they change,
// update this file only; the agenda form, hints and checks all read from here.
// The API stays the source of truth: its 422 messages are always shown.

export const SLOT_RULES = Object.freeze({
  /** Shortest slot, in minutes. */
  minMinutes: 15,
  /** Longest slot, in minutes (12 h). */
  maxMinutes: 12 * 60,
  /** How far ahead a slot may start, in days. */
  maxDaysAhead: 365,
  /** Default length of a new slot, in minutes. */
  defaultMinutes: 60,
})

/** "15 minutes", "12 hours", "1 h 30 min" */
export function formatMinutes(minutes) {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m} minute${m === 1 ? '' : 's'}`
  if (m === 0) return `${h} hour${h === 1 ? '' : 's'}`
  return `${h} h ${m} min`
}
