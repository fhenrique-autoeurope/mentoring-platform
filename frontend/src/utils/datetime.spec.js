import { describe, expect, it } from 'vitest'
import {
  formatDate,
  formatDateTime,
  formatRange,
  formatTime,
  isSameZonedDay,
  isValidTimeZone,
  listTimeZones,
  localWallTimeExists,
  offsetLabel,
  parseUtc,
  resolveTimeZone,
  timeZoneOffsetMinutes,
  toUtcIso,
  toZonedInputValue,
  zonedInputToUtcIso,
} from './datetime'

const en = { locale: 'en-GB' }

describe('parseUtc / toUtcIso', () => {
  it('parses API instants with Z', () => {
    expect(parseUtc('2026-12-01T09:00:00Z').getTime()).toBe(Date.UTC(2026, 11, 1, 9))
  })

  it('reads zone-less strings as UTC, not browser local time', () => {
    expect(toUtcIso('2026-12-01 09:00:00')).toBe('2026-12-01T09:00:00Z')
    expect(toUtcIso('2026-12-01T09:00')).toBe('2026-12-01T09:00:00Z')
  })

  it('keeps explicit offsets', () => {
    expect(toUtcIso('2026-12-01T09:00:00+01:00')).toBe('2026-12-01T08:00:00Z')
  })

  it('returns null for empty or invalid input', () => {
    expect(parseUtc(null)).toBeNull()
    expect(parseUtc('')).toBeNull()
    expect(parseUtc('not a date')).toBeNull()
    expect(toUtcIso(undefined)).toBeNull()
  })
})

describe('time zones', () => {
  it('validates IANA names', () => {
    expect(isValidTimeZone('Europe/Lisbon')).toBe(true)
    expect(isValidTimeZone('UTC')).toBe(true)
    expect(isValidTimeZone('Mars/Olympus')).toBe(false)
    expect(isValidTimeZone('')).toBe(false)
    expect(isValidTimeZone(null)).toBe(false)
  })

  it('accepts legacy IANA names that browsers report, unchanged', () => {
    // Chrome/V8 report e.g. Asia/Calcutta instead of Asia/Kolkata. The API accepts both.
    for (const zone of ['Asia/Calcutta', 'Europe/Kiev', 'America/Buenos_Aires', 'Asia/Katmandu']) {
      expect(isValidTimeZone(zone), zone).toBe(true)
      expect(resolveTimeZone(zone)).toBe(zone)
    }
    expect(formatTime('2026-12-01T09:00:00Z', { ...en, timeZone: 'Asia/Calcutta' })).toBe('14:30')
  })

  it('falls back to the browser zone for invalid names', () => {
    expect(resolveTimeZone('Asia/Tokyo')).toBe('Asia/Tokyo')
    expect(isValidTimeZone(resolveTimeZone('Mars/Olympus'))).toBe(true)
  })

  it('lists zones for a picker, including UTC', () => {
    const zones = listTimeZones()
    expect(zones).toContain('UTC')
    expect(zones).toContain('Europe/Lisbon')
    expect([...zones].sort()).toEqual(zones)
  })

  it('computes offsets, including DST and half-hour zones', () => {
    expect(timeZoneOffsetMinutes('Europe/Lisbon', '2026-12-01T12:00:00Z')).toBe(0)
    expect(timeZoneOffsetMinutes('Europe/Lisbon', '2026-07-01T12:00:00Z')).toBe(60)
    expect(timeZoneOffsetMinutes('America/Sao_Paulo', '2026-12-01T12:00:00Z')).toBe(-180)
    expect(timeZoneOffsetMinutes('Asia/Kolkata', '2026-12-01T12:00:00Z')).toBe(330)
    expect(offsetLabel('UTC', '2026-12-01T12:00:00Z')).toBe('GMT')
    expect(offsetLabel('Asia/Kolkata', '2026-12-01T12:00:00Z')).toBe('GMT+05:30')
    expect(offsetLabel('America/New_York', '2026-12-01T12:00:00Z')).toBe('GMT-05:00')
  })
})

describe('formatting UTC instants in the user zone', () => {
  const instant = '2026-12-01T09:00:00Z'

  it('shows the same instant differently per zone, with zone context', () => {
    expect(formatDateTime(instant, { ...en, timeZone: 'Europe/Lisbon' })).toBe('Tue, 1 Dec 2026, 09:00 (GMT)')
    expect(formatDateTime(instant, { ...en, timeZone: 'America/Sao_Paulo' })).toBe('Tue, 1 Dec 2026, 06:00 (GMT-03:00)')
    expect(formatDateTime(instant, { ...en, timeZone: 'Asia/Kolkata' })).toBe('Tue, 1 Dec 2026, 14:30 (GMT+05:30)')
  })

  it('applies summer time', () => {
    expect(formatDateTime('2026-07-01T09:00:00Z', { ...en, timeZone: 'Europe/Lisbon' })).toBe(
      'Wed, 1 Jul 2026, 10:00 (GMT+01:00)',
    )
  })

  it('moves the date across the day boundary', () => {
    // 23:30 UTC on 1 Dec is already 2 Dec in Tokyo and still 1 Dec in Los Angeles.
    expect(formatDate('2026-12-01T23:30:00Z', { ...en, timeZone: 'Asia/Tokyo' })).toBe('Wed, 2 Dec 2026')
    expect(formatDate('2026-12-01T23:30:00Z', { ...en, timeZone: 'America/Los_Angeles' })).toBe('Tue, 1 Dec 2026')
  })

  it('formats time only, optionally with the zone', () => {
    expect(formatTime(instant, { ...en, timeZone: 'Asia/Tokyo' })).toBe('18:00')
    expect(formatTime(instant, { ...en, timeZone: 'Asia/Tokyo', withZone: true })).toBe('18:00 (GMT+09:00)')
  })

  it('can omit the zone label', () => {
    expect(formatDateTime(instant, { ...en, timeZone: 'UTC', withZone: false })).toBe('Tue, 1 Dec 2026, 09:00')
  })

  it('returns an empty string for invalid values', () => {
    expect(formatDateTime('nope', { ...en, timeZone: 'UTC' })).toBe('')
    expect(formatRange(null, null, { ...en, timeZone: 'UTC' })).toBe('')
  })
})

describe('formatRange', () => {
  it('collapses a same-day range', () => {
    expect(
      formatRange('2026-12-01T09:00:00Z', '2026-12-01T10:00:00Z', { ...en, timeZone: 'America/Sao_Paulo' }),
    ).toBe('Tue, 1 Dec 2026, 06:00–07:00 (GMT-03:00)')
  })

  it('shows both dates when the range crosses local midnight', () => {
    expect(
      formatRange('2026-12-01T22:30:00Z', '2026-12-02T00:30:00Z', { ...en, timeZone: 'Europe/Berlin' }),
    ).toBe('Tue, 1 Dec 2026, 23:30 – Wed, 2 Dec 2026, 01:30 (GMT+01:00)')
  })

  it('shows both offsets when the range crosses a DST change', () => {
    // Lisbon leaves summer time at 02:00 local (01:00 UTC) on 25 Oct 2026.
    expect(
      formatRange('2026-10-24T23:30:00Z', '2026-10-25T03:30:00Z', { ...en, timeZone: 'Europe/Lisbon' }),
    ).toBe('Sun, 25 Oct 2026, 00:30 (GMT+01:00) – 03:30 (GMT)')
  })

  it('treats a range as same-day based on the viewer zone, not UTC', () => {
    // Crosses midnight in UTC, but is one afternoon in Sao Paulo.
    expect(isSameZonedDay('2026-12-01T23:00:00Z', '2026-12-02T00:00:00Z', 'UTC')).toBe(false)
    expect(isSameZonedDay('2026-12-01T23:00:00Z', '2026-12-02T00:00:00Z', 'America/Sao_Paulo')).toBe(true)
  })
})

describe('datetime-local input conversion', () => {
  it('converts a UTC instant to a wall-clock input value', () => {
    expect(toZonedInputValue('2026-12-01T23:30:00Z', 'Asia/Tokyo')).toBe('2026-12-02T08:30')
    expect(toZonedInputValue('bad', 'UTC')).toBe('')
  })

  it('converts a wall-clock value back to UTC', () => {
    expect(zonedInputToUtcIso('2026-12-01T09:00', 'America/Sao_Paulo')).toBe('2026-12-01T12:00:00Z')
    expect(zonedInputToUtcIso('2026-07-01T10:00', 'Europe/Lisbon')).toBe('2026-07-01T09:00:00Z')
    expect(zonedInputToUtcIso('2026-12-02T08:30', 'Asia/Tokyo')).toBe('2026-12-01T23:30:00Z')
  })

  it('round-trips', () => {
    const iso = '2026-12-01T09:15:00Z'
    for (const zone of ['UTC', 'Europe/Lisbon', 'America/New_York', 'Asia/Kolkata', 'Australia/Sydney']) {
      expect(zonedInputToUtcIso(toZonedInputValue(iso, zone), zone)).toBe(iso)
    }
  })

  it('handles DST gaps and overlaps', () => {
    // 01:30 does not exist in Lisbon on 2027-03-28 (01:00 -> 02:00): moves forward by the jump.
    expect(zonedInputToUtcIso('2027-03-28T01:30', 'Europe/Lisbon')).toBe('2027-03-28T01:30:00Z')
    // 01:30 happens twice in Lisbon on 2026-10-25: the earlier instant is used.
    expect(zonedInputToUtcIso('2026-10-25T01:30', 'Europe/Lisbon')).toBe('2026-10-25T00:30:00Z')
  })

  it('tells whether a wall-clock time exists in the zone', () => {
    // Skipped by the spring-forward jump.
    expect(localWallTimeExists('2027-03-28T01:30', 'Europe/Lisbon')).toBe(false)
    expect(localWallTimeExists('2027-03-28T02:00', 'Europe/Lisbon')).toBe(true)
    // Repeated in the autumn change, so it exists.
    expect(localWallTimeExists('2026-10-25T01:30', 'Europe/Lisbon')).toBe(true)
    expect(localWallTimeExists('2026-12-01T09:00', 'UTC')).toBe(true)
    expect(localWallTimeExists('2026-02-30T09:00', 'UTC')).toBe(false)
    expect(localWallTimeExists('not a time', 'UTC')).toBe(false)
  })

  it('rejects invalid input', () => {
    expect(zonedInputToUtcIso('2026-12-01T09:60', 'UTC')).toBeNull()
    expect(zonedInputToUtcIso('2026-12-01T24:00', 'UTC')).toBeNull()
    expect(zonedInputToUtcIso('2026-12-01T09:00:60', 'UTC')).toBeNull()
    expect(zonedInputToUtcIso('2026-02-30T09:00', 'UTC')).toBeNull()
    expect(zonedInputToUtcIso('tomorrow', 'UTC')).toBeNull()
    expect(zonedInputToUtcIso(null, 'UTC')).toBeNull()
  })
})
