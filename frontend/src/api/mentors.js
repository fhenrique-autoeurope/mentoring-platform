import { api, unwrap } from './client'

// Mentor discovery and booking (docs/api.md "Mentor search", "Availability
// slots", "Bookings and sessions").

/**
 * GET /api/mentors. `params` uses the API names: skill, min_price_cents,
 * max_price_cents, from, to, page, per_page. Resolves to the whole body
 * ({data, links, meta, filters, available_mentors_total}).
 */
export function searchMentors(params, { signal } = {}) {
  return api.get('/api/mentors', { query: params, signal })
}

/** Open, not-yet-started slots of one mentor: {data: Slot[], meta}. */
export function listMentorSlots(mentorId, { from, to, page, perPage = 50, signal } = {}) {
  return api.get(`/api/mentors/${mentorId}/slots`, { query: { from, to, page, per_page: perPage }, signal })
}

/** A fresh Idempotency-Key. One per booking attempt; reuse it when retrying the same request. */
export function newIdempotencyKey() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`
}

const KEY_PREFIX = 'booking-key:'

function keyName(mentorId, slotIds) {
  return `${KEY_PREFIX}${mentorId}:${[...slotIds].sort((a, b) => a - b).join(',')}`
}

/**
 * The Idempotency-Key for booking this set of slots. It is kept in
 * sessionStorage, so if a confirm times out and the mentee comes back to the
 * same review, the same key is sent and the API returns the original booking
 * instead of "slot taken". Falls back to a fresh key when storage is blocked.
 */
export function bookingKeyFor(mentorId, slotIds) {
  const name = keyName(mentorId, slotIds)
  try {
    const stored = globalThis.sessionStorage?.getItem(name)
    if (stored) return stored
    const key = newIdempotencyKey()
    globalThis.sessionStorage?.setItem(name, key)
    return key
  } catch {
    return newIdempotencyKey()
  }
}

/** Forget the key once the outcome is known (booked, or the slot is really gone). */
export function forgetBookingKey(mentorId, slotIds) {
  try {
    globalThis.sessionStorage?.removeItem(keyName(mentorId, slotIds))
  } catch {
    // storage blocked: nothing to forget
  }
}

/** Remove every stored key (on logout), so a later account never replays an old one. */
export function clearBookingKeys() {
  try {
    const store = globalThis.sessionStorage
    if (!store) return
    for (const name of Object.keys(store)) if (name.startsWith(KEY_PREFIX)) store.removeItem(name)
  } catch {
    // storage blocked: nothing to clear
  }
}

/** POST /api/bookings: books every slot in `slotIds` (atomic). Resolves to Booking[]. */
export async function createBookings(slotIds, idempotencyKey) {
  const body = await api.post('/api/bookings', { slot_ids: slotIds }, { headers: { 'Idempotency-Key': idempotencyKey } })
  return unwrap(body)
}
