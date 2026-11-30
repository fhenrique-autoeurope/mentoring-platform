import { CANCELLATION_RULES } from '../config/cancellationRules'
import { parseUtc } from './datetime'

const HOUR_MS = 3_600_000

const startOf = (booking) => parseUtc(booking.starts_at)?.getTime() ?? Number.NaN
const endOf = (booking) => parseUtc(booking.ends_at)?.getTime() ?? Number.NaN

/**
 * Split bookings into what is still to come and what is over.
 * - upcoming: confirmed and not ended yet, soonest first (a session that is
 *   running now is still upcoming, labelled "In progress" by the screen).
 * - past: ended or cancelled, most recent first.
 */
export function splitSessions(bookings, now = Date.now()) {
  const upcoming = []
  const past = []
  for (const booking of bookings) {
    if (booking.status === 'confirmed' && endOf(booking) > now) upcoming.push(booking)
    else past.push(booking)
  }
  upcoming.sort((a, b) => startOf(a) - startOf(b))
  past.sort((a, b) => startOf(b) - startOf(a))
  return { upcoming, past }
}

/** True while a confirmed session is running. */
export function isInProgress(booking, now = Date.now()) {
  return booking.status === 'confirmed' && startOf(booking) <= now && endOf(booking) > now
}

/**
 * Can this session still be cancelled? Returns {allowed, reason, deadline}:
 * reason is '' when allowed, else 'cancelled' | 'started' | 'cutoff'.
 * deadline is the last moment to cancel (a Date), when known. The backend
 * has the final say; this only decides what the screen offers.
 */
export function cancellationState(booking, now = Date.now(), { cutoffHours = CANCELLATION_RULES.cutoffHours } = {}) {
  const start = startOf(booking)
  const deadline = Number.isFinite(start) ? new Date(start - cutoffHours * HOUR_MS) : null
  if (booking.status === 'cancelled') return { allowed: false, reason: 'cancelled', deadline }
  if (!Number.isFinite(start) || start <= now) return { allowed: false, reason: 'started', deadline }
  if (now > deadline.getTime()) return { allowed: false, reason: 'cutoff', deadline }
  return { allowed: true, reason: '', deadline }
}

/** The other person in a session, from the viewer's side: {id, name} or null. */
export function otherParticipant(booking, role) {
  return (role === 'mentor' ? booking.mentee : booking.mentor) ?? null
}
