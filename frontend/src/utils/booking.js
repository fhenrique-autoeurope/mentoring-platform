import { BOOKING_RULES } from '../config/bookingRules'
import { formatMinutes } from '../config/slotRules'
import { zonedInputToUtcIso, parseUtc } from './datetime'
import { formatPrice, inputToCents } from './money'

/** The API accepts hourly prices from 0 to 1,000,000 cents. */
export const MAX_PRICE_CENTS = 1_000_000
/** Longest search window we send, in days. The API allows 366; 365 keeps clear of the DST edge. */
export const MAX_WINDOW_DAYS = 365

/**
 * Check a set of selected slots against the booking rules: slots must be
 * back to back (no gap) and add up to at most the contiguous limit.
 * Returns {ok, message, slots (sorted by start), totalMinutes}.
 */
export function checkSelection(slots, { maxMinutes = BOOKING_RULES.maxContiguousMinutes } = {}) {
  const sorted = [...slots].sort((a, b) => parseUtc(a.starts_at) - parseUtc(b.starts_at))
  const totalMinutes = sorted.reduce((sum, slot) => sum + (Number(slot.duration_minutes) || 0), 0)
  if (sorted.length === 0) return { ok: false, message: 'Choose at least one time.', slots: sorted, totalMinutes }
  for (let i = 1; i < sorted.length; i++) {
    if (parseUtc(sorted[i].starts_at).getTime() !== parseUtc(sorted[i - 1].ends_at).getTime()) {
      return {
        ok: false,
        message: 'Choose times that follow each other without a gap, or book one time at a time.',
        slots: sorted,
        totalMinutes,
      }
    }
  }
  if (totalMinutes > maxMinutes) {
    return {
      ok: false,
      message: `You can book at most ${formatMinutes(maxMinutes)} in a row. You chose ${formatMinutes(totalMinutes)}.`,
      slots: sorted,
      totalMinutes,
    }
  }
  return { ok: true, message: '', slots: sorted, totalMinutes }
}

/** Session price in cents: the hourly price pro rata for `minutes`. null when there is no price. */
export function sessionPriceCents(hourlyCents, minutes) {
  if (hourlyCents === null || hourlyCents === undefined || !Number.isFinite(Number(hourlyCents))) return null
  return Math.round((Number(hourlyCents) * minutes) / 60)
}

/**
 * Price of several slots: each slot is priced pro rata and rounded to a whole
 * cent, then summed (so 3 x 20 min at 10.00 is 3 x 3.33, as the API prices
 * each slot as its own booking). null when there is no price.
 */
export function slotsPriceCents(hourlyCents, slots) {
  if (hourlyCents === null || hourlyCents === undefined || !Number.isFinite(Number(hourlyCents))) return null
  return slots.reduce((sum, slot) => sum + sessionPriceCents(hourlyCents, Number(slot.duration_minutes) || 0), 0)
}

/**
 * What one booking costs, as the API says: `total_price_cents`. Returns null
 * when it is missing: `price_cents` is the HOURLY rate, so it is never a
 * fallback (showing it would be a wrong price).
 */
export function bookingTotalCents(booking) {
  return Number.isInteger(booking?.total_price_cents) ? booking.total_price_cents : null
}

/**
 * THE place where the price shown before booking is decided (picker and
 * review both call it). Uses `total_price_cents` from each slot when the API
 * sends it (nothing is computed here, the totals are only added up, as each
 * slot is its own booking). Until the API sends it, it falls back to pro rata
 * from the hourly price: remove the fallback then.
 * Returns {cents, text, fromApi}: text is '' without a price, 'Free' for 0.
 */
export function bookingPrice(hourlyCents, currency, slots) {
  const fromApi = slots.length > 0 && slots.every((slot) => Number.isInteger(slot.total_price_cents))
  const cents = fromApi
    ? slots.reduce((sum, slot) => sum + slot.total_price_cents, 0)
    : slotsPriceCents(hourlyCents, slots)
  if (cents === null) return { cents: null, text: '', fromApi: false }
  return { cents, text: cents === 0 ? 'Free' : formatPrice(cents, currency), fromApi }
}

/** "2026-12-31" plus 1 day is "2027-01-01". */
export function addDays(dateText, days) {
  const [y, m, d] = dateText.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
}

function daysBetween(a, b) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000)
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function isRealDate(text) {
  return DATE_RE.test(text) && addDays(text, 0) === text
}

/** Search form values: strings, as typed. */
export const EMPTY_FILTERS = Object.freeze({ skill: '', min: '', max: '', from: '', to: '' })

/** Route query (strings, possibly arrays or missing) to filter values and a page number. */
export function filtersFromQuery(query = {}) {
  const pick = (key) => {
    const value = Array.isArray(query[key]) ? query[key][0] : query[key]
    return typeof value === 'string' ? value : ''
  }
  const page = Number.parseInt(pick('page'), 10)
  return {
    filters: { skill: pick('skill'), min: pick('min'), max: pick('max'), from: pick('from'), to: pick('to') },
    page: Number.isInteger(page) && page > 1 ? page : 1,
  }
}

/** Filter values (and page) to the route query, leaving out empty ones. */
export function filtersToQuery(filters, page = 1) {
  const query = {}
  for (const key of Object.keys(EMPTY_FILTERS)) {
    const value = String(filters[key] ?? '').trim()
    if (value) query[key] = value
  }
  if (page > 1) query.page = String(page)
  return query
}

/** Skills text "Vue, laravel" to ["vue", "laravel"] (lowercase, no blanks or duplicates). */
export function parseSkills(text) {
  const skills = String(text ?? '')
    .split(',')
    .map((s) => s.trim().replace(/\s+/g, ' ').toLowerCase())
    .filter(Boolean)
  return [...new Set(skills)]
}

/**
 * Validate the filter values and convert them to API query params. Dates are
 * calendar days in `timeZone` (the mentee's zone): "from" starts at that
 * day's midnight, "to" includes the whole day.
 * Returns {params, errors}; errors is {field: message}.
 */
export function buildSearchParams(filters, { timeZone, page = 1, perPage = 12 } = {}) {
  const errors = {}
  const params = { page: page > 1 ? page : undefined, per_page: perPage }

  const skills = parseSkills(filters.skill)
  if (skills.length > 5) errors.skill = 'Use at most 5 skills.'
  else if (skills.length) params.skill = skills.join(',')

  const min = inputToCents(filters.min)
  const max = inputToCents(filters.max)
  if (Number.isNaN(min)) errors.min = 'Enter an amount such as 20 or 45.50.'
  else if (min !== null) params.min_price_cents = min
  if (Number.isNaN(max)) errors.max = 'Enter an amount such as 20 or 45.50.'
  else if (max !== null) params.max_price_cents = max
  for (const [field, cents] of [['min', min], ['max', max]]) {
    if (!errors[field] && cents !== null && cents > MAX_PRICE_CENTS) {
      errors[field] = `Enter an amount up to ${MAX_PRICE_CENTS / 100}.`
    }
  }
  if (!errors.min && !errors.max && min !== null && max !== null && max < min) {
    errors.max = 'The highest price must be at least the lowest price.'
  }

  const from = String(filters.from ?? '').trim()
  const to = String(filters.to ?? '').trim()
  if (from && !isRealDate(from)) errors.from = 'Enter a valid date.'
  if (to && !isRealDate(to)) errors.to = 'Enter a valid date.'
  if (!errors.from && !errors.to && from && to && to < from) errors.to = 'The last day must not be before the first day.'
  if (!errors.from && !errors.to && from && to && daysBetween(from, to) + 1 > MAX_WINDOW_DAYS) {
    errors.to = `Choose at most ${MAX_WINDOW_DAYS} days.`
  }
  if (from && !errors.from) params.from = zonedInputToUtcIso(`${from}T00:00`, timeZone)
  if (to && !errors.to) params.to = zonedInputToUtcIso(`${addDays(to, 1)}T00:00`, timeZone)

  return { params, errors }
}
