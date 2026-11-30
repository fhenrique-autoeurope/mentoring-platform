import { api } from './client'

// The signed-in user's sessions (docs/api.md "Bookings and sessions").
// Mentees: GET /api/bookings (booking.mentor). Mentors: GET /api/me/bookings (booking.mentee).

const PER_PAGE = 100

/**
 * All of the user's bookings, past and upcoming, cancelled included,
 * following pagination to the last page (nothing is cut off silently).
 */
export async function listSessions(role, { signal } = {}) {
  const path = role === 'mentor' ? '/api/me/bookings' : '/api/bookings'
  const bookings = []
  for (let page = 1; ; page++) {
    const body = await api.get(path, { query: { per_page: PER_PAGE, page }, signal })
    bookings.push(...(body?.data ?? []))
    if (page >= (body?.meta?.last_page ?? 1)) return bookings
  }
}

/** DELETE /api/bookings/{id}: cancels the session and reopens the slot (204). */
export async function cancelSession(id) {
  await api.delete(`/api/bookings/${id}`)
}
