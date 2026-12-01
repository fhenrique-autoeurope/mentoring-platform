// Calendar maths for the mentor agenda. Everything is done on local calendar
// dates ("YYYY-MM-DD") in the mentor's time zone, and converted to UTC
// instants only at the edges (API queries and payloads).

import { SLOT_RULES, formatMinutes } from '../config/slotRules'
import { localWallTimeExists, parseUtc, toZonedInputValue, zonedInputToUtcIso } from './datetime'

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/
const SKIPPED_TIME =
  'This time does not exist on that date in your time zone: the clocks go forward and skip it. Choose another time.'

function pad(n) {
  return String(n).padStart(2, '0')
}

/** True for a real calendar date ("2026-02-30" and "2026-13-01" are not). */
function isRealDate(date) {
  const match = DATE.exec(date ?? '')
  if (!match) return false
  const [, y, m, d] = match
  const t = new Date(Date.UTC(+y, +m - 1, +d))
  return t.getUTCFullYear() === +y && t.getUTCMonth() === +m - 1 && t.getUTCDate() === +d
}

/** Local calendar date of an instant in `timeZone`: "2026-12-08". */
export function localDate(value, timeZone) {
  return toZonedInputValue(value, timeZone).slice(0, 10)
}

/** Local wall-clock time of an instant in `timeZone`: "14:30". */
export function localTime(value, timeZone) {
  return toZonedInputValue(value, timeZone).slice(11, 16)
}

/** Add whole days to a calendar date: addDays("2026-12-31", 1) -> "2027-01-01". */
export function addDays(date, days) {
  const [, y, m, d] = DATE.exec(date)
  const t = new Date(Date.UTC(+y, +m - 1, +d + days))
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`
}

/** Monday of the week that contains `date`. */
export function startOfWeek(date) {
  const [, y, m, d] = DATE.exec(date)
  const weekday = new Date(Date.UTC(+y, +m - 1, +d)).getUTCDay() // 0 = Sunday
  return addDays(date, -((weekday + 6) % 7))
}

/** The 7 calendar dates of the week starting on `monday`. */
export function weekDates(monday) {
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i))
}

/** UTC window [from, to) covering the local week that starts on `monday`. */
export function weekWindow(monday, timeZone) {
  return {
    from: zonedInputToUtcIso(`${monday}T00:00`, timeZone),
    to: zonedInputToUtcIso(`${addDays(monday, 7)}T00:00`, timeZone),
  }
}

/** Group slots by the local date of their start, sorted by start. */
export function groupByLocalDate(slots, timeZone) {
  const groups = {}
  for (const slot of [...slots].sort((a, b) => parseUtc(a.starts_at) - parseUtc(b.starts_at))) {
    const key = localDate(slot.starts_at, timeZone)
    ;(groups[key] ??= []).push(slot)
  }
  return groups
}

/** 'booked' | 'past' (already started) | 'open' */
export function slotState(slot, now = new Date()) {
  if (slot.status === 'booked') return 'booked'
  if (parseUtc(slot.starts_at) <= now) return 'past'
  return 'open'
}

/** Only open, future slots can be edited or removed (booked/started give 409). */
export function isEditable(slot, now = new Date()) {
  return slotState(slot, now) === 'open'
}

/** Form values for an existing slot: {date, start, end, nextDay}. */
export function slotToForm(slot, timeZone) {
  const date = localDate(slot.starts_at, timeZone)
  const endDate = localDate(slot.ends_at, timeZone)
  return {
    date,
    start: localTime(slot.starts_at, timeZone),
    end: localTime(slot.ends_at, timeZone),
    nextDay: endDate !== date,
  }
}

/** Default form values for a new slot on `date`: next full hour, default length. */
export function newSlotForm(date, timeZone, now = new Date()) {
  const today = localDate(now, timeZone)
  let day = date && date >= today ? date : today
  let hour = 9
  if (day === today) {
    hour = Number(localTime(now, timeZone).slice(0, 2)) + 1
    if (hour > 23) {
      day = addDays(today, 1)
      hour = 9
    }
  }
  const startMinutes = hour * 60
  const endMinutes = startMinutes + SLOT_RULES.defaultMinutes
  return {
    date: day,
    start: `${pad(hour)}:00`,
    end: `${pad(Math.floor(endMinutes / 60) % 24)}:${pad(endMinutes % 60)}`,
    nextDay: endMinutes >= 24 * 60,
  }
}

/**
 * UTC instants for the form's local values, without checking any rule.
 * Returns {starts_at, ends_at, minutes}, or null when a value is missing or invalid.
 */
export function slotFormTimes(form, timeZone) {
  if (!DATE.test(form.date ?? '') || !TIME.test(form.start ?? '') || !TIME.test(form.end ?? '')) return null
  const endDate = form.nextDay ? addDays(form.date, 1) : form.date
  const startsAt = zonedInputToUtcIso(`${form.date}T${form.start}`, timeZone)
  const endsAt = zonedInputToUtcIso(`${endDate}T${form.end}`, timeZone)
  if (!startsAt || !endsAt) return null
  return { starts_at: startsAt, ends_at: endsAt, minutes: Math.round((parseUtc(endsAt) - parseUtc(startsAt)) / 60000) }
}

/**
 * Check the form and build the API payload.
 * Returns {errors, payload}: errors keyed by form field (date, start, end);
 * payload {starts_at, ends_at} in UTC only when there are no errors.
 * `others` are the mentor's loaded slots, for the overlap check
 * (`ignoreId` skips the slot being edited). The API checks overlaps too.
 */
export function validateSlotForm(form, { timeZone, others = [], ignoreId = null, now = new Date(), formatRange }) {
  const errors = {}
  if (!DATE.test(form.date ?? '')) errors.date = 'Choose a date.'
  else if (!isRealDate(form.date)) errors.date = 'That date does not exist. Choose a valid date.'
  if (!TIME.test(form.start ?? '')) errors.start = 'Enter a start time, e.g. 09:00.'
  if (!TIME.test(form.end ?? '')) errors.end = 'Enter an end time, e.g. 10:00.'
  if (Object.keys(errors).length) return { errors, payload: null }

  const endDate = form.nextDay ? addDays(form.date, 1) : form.date
  // Reject wall-clock times that the zone skips at a DST jump; otherwise the
  // start silently moves forward and looks like "end before start".
  if (!localWallTimeExists(`${form.date}T${form.start}`, timeZone)) errors.start = SKIPPED_TIME
  if (!localWallTimeExists(`${endDate}T${form.end}`, timeZone)) errors.end = SKIPPED_TIME
  if (Object.keys(errors).length) return { errors, payload: null }

  const startsAt = zonedInputToUtcIso(`${form.date}T${form.start}`, timeZone)
  const endsAt = zonedInputToUtcIso(`${endDate}T${form.end}`, timeZone)
  if (!startsAt) return { errors: { date: 'Choose a valid date.' }, payload: null }
  if (!endsAt) return { errors: { end: 'Enter a valid end time.' }, payload: null }

  const start = parseUtc(startsAt)
  const end = parseUtc(endsAt)
  const minutes = Math.round((end - start) / 60000)

  if (start <= now) errors.start = 'The start must be in the future.'
  else if (start - now > SLOT_RULES.maxDaysAhead * 86400000)
    errors.date = `You can publish slots at most ${SLOT_RULES.maxDaysAhead} days ahead.`

  if (end <= start)
    errors.end = form.nextDay
      ? 'The end must be after the start.'
      : 'The end must be after the start. For a slot that ends after midnight, tick "Ends the next day".'
  else if (minutes < SLOT_RULES.minMinutes)
    errors.end = `A slot must be at least ${formatMinutes(SLOT_RULES.minMinutes)} long.`
  else if (minutes > SLOT_RULES.maxMinutes)
    errors.end = `A slot can be at most ${formatMinutes(SLOT_RULES.maxMinutes)} long.`

  if (!errors.start && !errors.end) {
    // End is exclusive: 10:00-11:00 and 11:00-12:00 do not overlap.
    const clash = others.find(
      (s) => s.id !== ignoreId && parseUtc(s.starts_at) < end && parseUtc(s.ends_at) > start,
    )
    if (clash) {
      const when = formatRange ? formatRange(clash.starts_at, clash.ends_at) : `${clash.starts_at}–${clash.ends_at}`
      errors.start = `This overlaps your ${clash.status === 'booked' ? 'booked ' : ''}slot ${when}.`
    }
  }

  if (Object.keys(errors).length) return { errors, payload: null }
  return { errors, payload: { starts_at: startsAt, ends_at: endsAt }, minutes }
}

/** API 422 field -> form field. */
export function mapSlotApiErrors(apiErrors = {}) {
  const map = { starts_at: 'start', ends_at: 'end' }
  const out = {}
  for (const [key, messages] of Object.entries(apiErrors)) {
    const field = map[key] ?? key
    out[field] = Array.isArray(messages) ? messages[0] : messages
  }
  return out
}
