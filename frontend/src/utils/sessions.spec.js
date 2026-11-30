import { describe, expect, it } from 'vitest'
import { cancellationState, isInProgress, otherParticipant, splitSessions } from './sessions'

const NOW = Date.parse('2026-12-01T12:00:00Z')
const booking = (id, start, end, status = 'confirmed') => ({ id, starts_at: start, ends_at: end, status })

describe('splitSessions', () => {
  it('puts confirmed sessions that have not ended in upcoming (soonest first) and the rest in past (latest first)', () => {
    const list = [
      booking(1, '2026-12-10T10:00:00Z', '2026-12-10T11:00:00Z'),
      booking(2, '2026-12-05T10:00:00Z', '2026-12-05T11:00:00Z'),
      booking(3, '2026-11-20T10:00:00Z', '2026-11-20T11:00:00Z'),
      booking(4, '2026-11-25T10:00:00Z', '2026-11-25T11:00:00Z'),
      booking(5, '2026-12-12T10:00:00Z', '2026-12-12T11:00:00Z', 'cancelled'),
      booking(6, '2026-12-01T11:30:00Z', '2026-12-01T12:30:00Z'), // running now
    ]
    const { upcoming, past } = splitSessions(list, NOW)
    expect(upcoming.map((b) => b.id)).toEqual([6, 2, 1])
    expect(past.map((b) => b.id)).toEqual([5, 4, 3])
  })

  it('handles an empty list', () => {
    expect(splitSessions([], NOW)).toEqual({ upcoming: [], past: [] })
  })
})

describe('isInProgress', () => {
  it('is true only while a confirmed session is running', () => {
    expect(isInProgress(booking(1, '2026-12-01T11:30:00Z', '2026-12-01T12:30:00Z'), NOW)).toBe(true)
    expect(isInProgress(booking(1, '2026-12-01T13:00:00Z', '2026-12-01T14:00:00Z'), NOW)).toBe(false)
    expect(isInProgress(booking(1, '2026-12-01T11:30:00Z', '2026-12-01T12:30:00Z', 'cancelled'), NOW)).toBe(false)
  })
})

describe('cancellationState', () => {
  it('allows cancelling up to 24 hours before the start, and gives the deadline', () => {
    const far = cancellationState(booking(1, '2026-12-05T12:00:00Z', '2026-12-05T13:00:00Z'), NOW)
    expect(far.allowed).toBe(true)
    expect(far.deadline.toISOString()).toBe('2026-12-04T12:00:00.000Z')
    // exactly 24 h ahead is still allowed
    expect(cancellationState(booking(1, '2026-12-02T12:00:00Z', '2026-12-02T13:00:00Z'), NOW).allowed).toBe(true)
  })

  it('refuses inside the cutoff, after the start, and when already cancelled', () => {
    expect(cancellationState(booking(1, '2026-12-02T11:59:00Z', '2026-12-02T13:00:00Z'), NOW)).toMatchObject({
      allowed: false,
      reason: 'cutoff',
    })
    expect(cancellationState(booking(1, '2026-12-01T11:00:00Z', '2026-12-01T13:00:00Z'), NOW).reason).toBe('started')
    expect(cancellationState(booking(1, '2026-12-09T11:00:00Z', '2026-12-09T13:00:00Z', 'cancelled'), NOW).reason).toBe(
      'cancelled',
    )
    expect(cancellationState({ id: 1, status: 'confirmed', starts_at: 'garbage' }, NOW)).toMatchObject({
      allowed: false,
      reason: 'started',
      deadline: null,
    })
  })

  it('takes the cutoff from the rules, or from an override', () => {
    const b = booking(1, '2026-12-01T20:00:00Z', '2026-12-01T21:00:00Z') // 8 h ahead
    expect(cancellationState(b, NOW).allowed).toBe(false)
    expect(cancellationState(b, NOW, { cutoffHours: 2 }).allowed).toBe(true)
  })
})

describe('otherParticipant', () => {
  it('is the mentee for a mentor and the mentor for a mentee', () => {
    const b = { mentor: { id: 1, name: 'Ana' }, mentee: { id: 2, name: 'Bea' } }
    expect(otherParticipant(b, 'mentor')).toEqual({ id: 2, name: 'Bea' })
    expect(otherParticipant(b, 'mentee')).toEqual({ id: 1, name: 'Ana' })
    expect(otherParticipant({}, 'mentee')).toBeNull()
  })
})
