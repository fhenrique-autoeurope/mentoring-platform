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

/** POST /api/bookings: books every slot in `slotIds` (atomic). Resolves to Booking[]. */
export async function createBookings(slotIds, idempotencyKey) {
  const body = await api.post('/api/bookings', { slot_ids: slotIds }, { headers: { 'Idempotency-Key': idempotencyKey } })
  return unwrap(body)
}
