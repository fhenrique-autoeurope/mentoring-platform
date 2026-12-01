import { api, unwrap } from './client'

// The signed-in mentor's own slots (docs/api.md "Availability slots").
// Slot = {id, mentor_id, starts_at, ends_at, duration_minutes, status: 'open'|'booked'}

const PER_PAGE = 100
const MAX_PAGES = 20

/**
 * All of the mentor's slots that start in [from, to) (UTC ISO strings),
 * open and booked, following pagination.
 */
export async function listMySlots({ from, to, signal } = {}) {
  const slots = []
  for (let page = 1; page <= MAX_PAGES; page++) {
    const body = await api.get('/api/me/slots', { query: { from, to, per_page: PER_PAGE, page }, signal })
    slots.push(...(body?.data ?? []))
    const last = body?.meta?.last_page ?? 1
    if (page >= last) break
  }
  return slots
}

/** True when the mentor has at least one upcoming slot (open or booked). */
export async function hasUpcomingSlots({ signal } = {}) {
  const body = await api.get('/api/me/slots', { query: { per_page: 1 }, signal })
  return (body?.meta?.total ?? body?.data?.length ?? 0) > 0
}

/**
 * True when the mentor has at least one OPEN slot that has not started yet
 * (booked slots and slots in the past do not count as "published").
 */
export async function hasOpenFutureSlots({ signal } = {}) {
  const body = await api.get('/api/me/slots', {
    query: { status: 'open', from: new Date().toISOString(), per_page: 1 },
    signal,
  })
  return (body?.meta?.total ?? body?.data?.length ?? 0) > 0
}

export async function createSlot({ starts_at, ends_at }) {
  return unwrap(await api.post('/api/me/slots', { starts_at, ends_at }))
}

export async function updateSlot(id, { starts_at, ends_at }) {
  return unwrap(await api.patch(`/api/me/slots/${id}`, { starts_at, ends_at }))
}

export async function deleteSlot(id) {
  await api.delete(`/api/me/slots/${id}`)
}
