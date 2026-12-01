import { describe, expect, it } from 'vitest'
import { SLOT_RULES, formatMinutes } from '../config/slotRules'
import {
  addDays,
  groupByLocalDate,
  isEditable,
  localDate,
  mapSlotApiErrors,
  newSlotForm,
  slotState,
  slotFormTimes,
  slotToForm,
  startOfWeek,
  validateSlotForm,
  weekDates,
  weekWindow,
} from './agenda'

const NOW = new Date('2026-11-30T12:00:00Z')
const slot = (id, starts_at, ends_at, status = 'open') => ({ id, starts_at, ends_at, status, duration_minutes: 60 })

describe('calendar dates', () => {
  it('adds days across month and year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })

  it('finds the Monday of a week', () => {
    expect(startOfWeek('2026-11-30')).toBe('2026-11-30') // Monday
    expect(startOfWeek('2026-12-06')).toBe('2026-11-30') // Sunday
    expect(startOfWeek('2026-12-01')).toBe('2026-11-30')
    expect(weekDates('2026-11-30')).toHaveLength(7)
    expect(weekDates('2026-11-30')[6]).toBe('2026-12-06')
  })

  it('turns a local week into a UTC window in the mentor zone', () => {
    expect(weekWindow('2026-11-30', 'America/Sao_Paulo')).toEqual({
      from: '2026-11-30T03:00:00Z',
      to: '2026-12-07T03:00:00Z',
    })
    expect(weekWindow('2026-11-30', 'Asia/Tokyo')).toEqual({
      from: '2026-11-29T15:00:00Z',
      to: '2026-12-06T15:00:00Z',
    })
  })

  it('groups slots by the local day of their start', () => {
    const slots = [slot(2, '2026-12-02T02:00:00Z', '2026-12-02T03:00:00Z'), slot(1, '2026-12-01T13:00:00Z', '2026-12-01T14:00:00Z')]
    // 02:00Z on 2 Dec is still 1 Dec, 23:00 in Sao Paulo.
    expect(groupByLocalDate(slots, 'America/Sao_Paulo')).toEqual({ '2026-12-01': [slots[1], slots[0]] })
    expect(Object.keys(groupByLocalDate(slots, 'UTC'))).toEqual(['2026-12-01', '2026-12-02'])
    expect(localDate('2026-12-02T02:00:00Z', 'America/Sao_Paulo')).toBe('2026-12-01')
  })
})

describe('slot state', () => {
  it('marks booked and started slots as not editable', () => {
    expect(slotState(slot(1, '2026-12-01T10:00:00Z', '2026-12-01T11:00:00Z'), NOW)).toBe('open')
    expect(slotState(slot(1, '2026-12-01T10:00:00Z', '2026-12-01T11:00:00Z', 'booked'), NOW)).toBe('booked')
    expect(slotState(slot(1, '2026-11-30T11:30:00Z', '2026-11-30T12:30:00Z'), NOW)).toBe('past')
    expect(isEditable(slot(1, '2026-12-01T10:00:00Z', '2026-12-01T11:00:00Z'), NOW)).toBe(true)
    expect(isEditable(slot(1, '2026-12-01T10:00:00Z', '2026-12-01T11:00:00Z', 'booked'), NOW)).toBe(false)
    expect(isEditable(slot(1, '2026-11-30T11:30:00Z', '2026-11-30T12:30:00Z'), NOW)).toBe(false)
  })
})

describe('slot form', () => {
  const zone = 'America/Sao_Paulo'
  const base = { date: '2026-12-08', start: '10:00', end: '11:30', nextDay: false }

  it('prefills an existing slot in the mentor zone, including next-day ends', () => {
    expect(slotToForm(slot(1, '2026-12-08T13:00:00Z', '2026-12-08T14:30:00Z'), zone)).toEqual(base)
    expect(slotToForm(slot(1, '2026-12-10T02:00:00Z', '2026-12-10T03:30:00Z'), zone)).toEqual({
      date: '2026-12-09',
      start: '23:00',
      end: '00:30',
      nextDay: true,
    })
  })

  it('suggests the next full hour today, with the default length', () => {
    // 12:00Z = 09:00 in Sao Paulo
    expect(newSlotForm(null, zone, NOW)).toEqual({ date: '2026-11-30', start: '10:00', end: '11:00', nextDay: false })
    expect(newSlotForm('2026-12-05', zone, NOW)).toEqual({ date: '2026-12-05', start: '09:00', end: '10:00', nextDay: false })
    // A past date falls back to today.
    expect(newSlotForm('2026-11-01', zone, NOW).date).toBe('2026-11-30')
    // 23:30 local: next hour is tomorrow.
    expect(newSlotForm(null, 'UTC', new Date('2026-11-30T23:30:00Z')).date).toBe('2026-12-01')
  })

  it('builds a UTC payload from local wall-clock values', () => {
    const { errors, payload, minutes } = validateSlotForm(base, { timeZone: zone, now: NOW })
    expect(errors).toEqual({})
    expect(payload).toEqual({ starts_at: '2026-12-08T13:00:00Z', ends_at: '2026-12-08T14:30:00Z' })
    expect(minutes).toBe(90)
  })

  it('supports slots that end after midnight', () => {
    const { payload } = validateSlotForm({ date: '2026-12-09', start: '23:00', end: '00:30', nextDay: true }, { timeZone: zone, now: NOW })
    expect(payload).toEqual({ starts_at: '2026-12-10T02:00:00Z', ends_at: '2026-12-10T03:30:00Z' })
  })

  it('rejects end before start, with a hint about midnight', () => {
    const { errors, payload } = validateSlotForm({ ...base, end: '09:00' }, { timeZone: zone, now: NOW })
    expect(payload).toBeNull()
    expect(errors.end).toMatch(/end must be after the start/)
    expect(errors.end).toMatch(/Ends the next day/)
    expect(validateSlotForm({ ...base, end: '10:00' }, { timeZone: zone, now: NOW }).errors.end).toMatch(/after the start/)
  })

  it('gives a date error, not the DST message, for a date that does not exist', () => {
    for (const date of ['2026-02-30', '2026-13-01', '2026-04-31', '2027-02-29']) {
      const { errors, payload } = validateSlotForm({ ...base, date }, { timeZone: zone, now: NOW })
      expect(payload).toBeNull()
      expect(errors.date).toBe('That date does not exist. Choose a valid date.')
      expect(errors.start).toBeUndefined()
      expect(errors.end).toBeUndefined()
    }
    // A real date is fine (the only message is the 365 day limit), and a real DST gap still gets the DST message.
    expect(validateSlotForm({ ...base, date: '2026-12-31' }, { timeZone: zone, now: NOW }).errors.date).toBeUndefined()
    const leap = new Date('2028-02-01T12:00:00Z')
    expect(validateSlotForm({ ...base, date: '2028-02-29' }, { timeZone: zone, now: leap }).errors.date).toBeUndefined()
    expect(
      validateSlotForm({ date: '2027-03-28', start: '01:30', end: '02:30', nextDay: false }, { timeZone: 'Europe/Lisbon', now: NOW }).errors.start,
    ).toMatch(/clocks go forward/)
  })

  it('explains a time skipped by the DST jump instead of "end before start"', () => {
    // Lisbon 2027-03-28 01:30 does not exist (01:00 -> 02:00).
    const form = { date: '2027-03-28', start: '01:30', end: '03:00', nextDay: false }
    const { errors, payload } = validateSlotForm(form, { timeZone: 'Europe/Lisbon', now: NOW })
    expect(payload).toBeNull()
    expect(errors.start).toMatch(/does not exist/)
    expect(errors.end).toBeUndefined()
    // A valid time on the same day still saves.
    expect(validateSlotForm({ ...form, start: '02:00' }, { timeZone: 'Europe/Lisbon', now: NOW }).errors).toEqual({})
  })

  it('applies the length and horizon limits from SLOT_RULES', () => {
    const short = validateSlotForm({ ...base, end: '10:10' }, { timeZone: zone, now: NOW })
    expect(short.errors.end).toBe(`A slot must be at least ${formatMinutes(SLOT_RULES.minMinutes)} long.`)
    const long = validateSlotForm({ ...base, start: '08:00', end: '20:01' }, { timeZone: zone, now: NOW })
    expect(long.errors.end).toBe(`A slot can be at most ${formatMinutes(SLOT_RULES.maxMinutes)} long.`)
    expect(validateSlotForm({ ...base, start: '08:00', end: '20:00' }, { timeZone: zone, now: NOW }).errors).toEqual({})
    const far = validateSlotForm({ ...base, date: addDays('2026-11-30', SLOT_RULES.maxDaysAhead + 1) }, { timeZone: zone, now: NOW })
    expect(far.errors.date).toMatch(new RegExp(`${SLOT_RULES.maxDaysAhead} days ahead`))
  })

  it('rejects starts in the past and missing values', () => {
    expect(validateSlotForm({ ...base, date: '2026-11-30', start: '08:00', end: '09:00' }, { timeZone: zone, now: NOW }).errors.start).toMatch(/future/)
    expect(validateSlotForm({ date: '', start: '', end: '' }, { timeZone: zone, now: NOW }).errors).toEqual({
      date: 'Choose a date.',
      start: 'Enter a start time, e.g. 09:00.',
      end: 'Enter an end time, e.g. 10:00.',
    })
  })

  it('detects overlaps with loaded slots (end exclusive), skipping the edited slot', () => {
    const others = [slot(7, '2026-12-08T14:00:00Z', '2026-12-08T15:00:00Z', 'booked')]
    const clash = validateSlotForm(base, { timeZone: zone, now: NOW, others, formatRange: () => '11:00–12:00' })
    expect(clash.errors.start).toBe('This overlaps your booked slot 11:00–12:00.')
    // 10:00–11:00 local = 13:00–14:00Z touches but does not overlap 14:00Z.
    expect(validateSlotForm({ ...base, end: '11:00' }, { timeZone: zone, now: NOW, others }).errors).toEqual({})
    expect(validateSlotForm(base, { timeZone: zone, now: NOW, others, ignoreId: 7 }).errors).toEqual({})
  })

  it('computes the times for the preview without applying rules', () => {
    expect(slotFormTimes({ ...base, date: '2030-01-01' }, zone)).toEqual({
      starts_at: '2030-01-01T13:00:00Z',
      ends_at: '2030-01-01T14:30:00Z',
      minutes: 90,
    })
    expect(slotFormTimes({ ...base, start: '' }, zone)).toBeNull()
  })

  it('maps API field errors to form fields', () => {
    expect(mapSlotApiErrors({ starts_at: ['Overlaps.'], ends_at: ['Too long.'] })).toEqual({ start: 'Overlaps.', end: 'Too long.' })
  })
})
