// Date and time helpers.
//
// The API stores and returns every instant in UTC (ISO 8601 with `Z`, e.g.
// "2026-12-01T09:00:00Z"). The UI shows each instant in the active user's
// IANA time zone (e.g. "Europe/Lisbon"). Use these helpers (or the
// `useDateTime` composable, which binds them to the signed-in user's zone)
// instead of `Date#toLocaleString`, which silently uses the browser's zone.

const NAIVE_DATETIME = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/
const LOCAL_INPUT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/

/** The browser's IANA time zone, or "UTC" if the browser cannot tell. */
export function browserTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

/** True when `timeZone` is an IANA name that this browser understands. */
export function isValidTimeZone(timeZone) {
  if (typeof timeZone !== 'string' || timeZone === '') return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone })
    return true
  } catch {
    return false
  }
}

/** `timeZone` if valid, else the browser's zone. */
export function resolveTimeZone(timeZone) {
  return isValidTimeZone(timeZone) ? timeZone : browserTimeZone()
}

/** IANA zone names for a picker, sorted, always including "UTC". */
export function listTimeZones() {
  let zones = []
  try {
    zones = Intl.supportedValuesOf?.('timeZone') ?? []
  } catch {
    zones = []
  }
  const set = new Set(zones)
  set.add('UTC')
  const browser = browserTimeZone()
  if (isValidTimeZone(browser)) set.add(browser)
  return [...set].sort()
}

/**
 * Parse a UTC instant from the API into a Date.
 * Accepts ISO strings with `Z` or an offset, Date objects and epoch ms.
 * A string without a zone ("2026-12-01 09:00:00") is read as UTC, because
 * the API only ever stores UTC. Returns null for empty or invalid input.
 */
export function parseUtc(value) {
  if (value == null || value === '') return null
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : new Date(value.getTime())
  if (typeof value === 'number') return Number.isFinite(value) ? new Date(value) : null
  if (typeof value !== 'string') return null
  let text = value.trim()
  if (NAIVE_DATETIME.test(text)) text = `${text.replace(' ', 'T')}Z`
  const date = new Date(text)
  return Number.isNaN(date.getTime()) ? null : date
}

/** UTC ISO 8601 string without milliseconds, the format the API expects. */
export function toUtcIso(value) {
  const date = parseUtc(value)
  return date ? date.toISOString().replace(/\.\d{3}Z$/, 'Z') : null
}

function zonedParts(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date)
  const get = (type) => Number(parts.find((p) => p.type === type).value)
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour'),
    minute: get('minute'),
    second: get('second'),
  }
}

/** Offset of `timeZone` from UTC at `value`, in minutes (Lisbon summer: 60). */
export function timeZoneOffsetMinutes(timeZone, value = new Date()) {
  const date = parseUtc(value)
  if (!date) return null
  const p = zonedParts(date, timeZone)
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
  const exact = Math.floor(date.getTime() / 1000) * 1000
  return Math.round((asUtc - exact) / 60000)
}

/** "GMT+01:00"-style offset label for `timeZone` at `value` ("GMT" for UTC). */
export function offsetLabel(timeZone, value = new Date()) {
  const minutes = timeZoneOffsetMinutes(timeZone, value)
  if (minutes == null) return ''
  if (minutes === 0) return 'GMT'
  const sign = minutes > 0 ? '+' : '-'
  const abs = Math.abs(minutes)
  const hh = String(Math.floor(abs / 60)).padStart(2, '0')
  const mm = String(abs % 60).padStart(2, '0')
  return `GMT${sign}${hh}:${mm}`
}

/** Readable zone label for pickers and hints: "Europe/Lisbon (GMT)". */
export function timeZoneLabel(timeZone, value = new Date()) {
  const zone = resolveTimeZone(timeZone)
  return `${zone.replace(/_/g, ' ')} (${offsetLabel(zone, value)})`
}

const DATE_OPTIONS = { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }
const TIME_OPTIONS = { hour: '2-digit', minute: '2-digit' }

function formatter(locale, timeZone, options) {
  return new Intl.DateTimeFormat(locale, { timeZone: resolveTimeZone(timeZone), ...options })
}

/**
 * Format a UTC instant as a date and time in `timeZone`.
 * "Tue, 1 Dec 2026, 09:00 (GMT)" with the default en-GB-like options.
 * Options: timeZone, locale, withZone (default true).
 */
export function formatDateTime(value, { timeZone, locale, withZone = true } = {}) {
  const date = parseUtc(value)
  if (!date) return ''
  const zone = resolveTimeZone(timeZone)
  const text = formatter(locale, zone, { ...DATE_OPTIONS, ...TIME_OPTIONS }).format(date)
  return withZone ? `${text} (${offsetLabel(zone, date)})` : text
}

/** Date only, in `timeZone`: "Tue, 1 Dec 2026". */
export function formatDate(value, { timeZone, locale } = {}) {
  const date = parseUtc(value)
  if (!date) return ''
  return formatter(locale, timeZone, DATE_OPTIONS).format(date)
}

/** Time only, in `timeZone`: "09:00", or "09:00 (GMT)" with withZone. */
export function formatTime(value, { timeZone, locale, withZone = false } = {}) {
  const date = parseUtc(value)
  if (!date) return ''
  const zone = resolveTimeZone(timeZone)
  const text = formatter(locale, zone, TIME_OPTIONS).format(date)
  return withZone ? `${text} (${offsetLabel(zone, date)})` : text
}

/** True when both instants fall on the same calendar day in `timeZone`. */
export function isSameZonedDay(a, b, timeZone) {
  const da = parseUtc(a)
  const db = parseUtc(b)
  if (!da || !db) return false
  const zone = resolveTimeZone(timeZone)
  const pa = zonedParts(da, zone)
  const pb = zonedParts(db, zone)
  return pa.year === pb.year && pa.month === pb.month && pa.day === pb.day
}

/**
 * Format a start/end pair (a slot or a session) in `timeZone`.
 * Same day:   "Tue, 1 Dec 2026, 09:00–10:00 (GMT)"
 * Other days: "Tue, 1 Dec 2026, 23:00 – Wed, 2 Dec 2026, 00:30 (GMT)"
 * Across a DST change each end gets its own offset:
 *             "Sun, 25 Oct 2026, 00:30 (GMT+01:00) – 03:30 (GMT)"
 */
export function formatRange(start, end, { timeZone, locale, withZone = true } = {}) {
  const from = parseUtc(start)
  const to = parseUtc(end)
  if (!from) return ''
  if (!to) return formatDateTime(from, { timeZone, locale, withZone })
  const zone = resolveTimeZone(timeZone)
  const startOffset = offsetLabel(zone, from)
  const endOffset = offsetLabel(zone, to)
  if (withZone && startOffset !== endOffset) {
    const a = formatDateTime(from, { timeZone: zone, locale, withZone: false })
    const b = isSameZonedDay(from, to, zone)
      ? formatTime(to, { timeZone: zone, locale })
      : formatDateTime(to, { timeZone: zone, locale, withZone: false })
    return `${a} (${startOffset}) – ${b} (${endOffset})`
  }
  const zoneText = withZone ? ` (${startOffset})` : ''
  if (isSameZonedDay(from, to, zone)) {
    const day = formatDate(from, { timeZone: zone, locale })
    const t1 = formatTime(from, { timeZone: zone, locale })
    const t2 = formatTime(to, { timeZone: zone, locale })
    return `${day}, ${t1}–${t2}${zoneText}`
  }
  const a = formatDateTime(from, { timeZone: zone, locale, withZone: false })
  const b = formatDateTime(to, { timeZone: zone, locale, withZone: false })
  return `${a} – ${b}${zoneText}`
}

/**
 * Wall-clock value of a UTC instant in `timeZone`, as used by
 * <input type="datetime-local">: "2026-12-01T09:00".
 */
export function toZonedInputValue(value, timeZone) {
  const date = parseUtc(value)
  if (!date) return ''
  const p = zonedParts(date, resolveTimeZone(timeZone))
  const pad = (n, len = 2) => String(n).padStart(len, '0')
  return `${pad(p.year, 4)}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`
}

/**
 * True when `timeZone` has this wall-clock time on that date.
 * False for the hour skipped by a DST jump (e.g. Lisbon 01:30 on 28 Mar 2027)
 * and for invalid input.
 */
export function localWallTimeExists(localValue, timeZone) {
  const match = typeof localValue === 'string' ? LOCAL_INPUT.exec(localValue.trim()) : null
  if (!match) return false
  const [, y, mo, d, h, mi, s = '0'] = match
  if (+h > 23 || +mi > 59 || +s > 59) return false
  const wallAsUtc = Date.UTC(+y, +mo - 1, +d, +h, +mi, +s)
  const check = new Date(wallAsUtc)
  if (check.getUTCMonth() !== +mo - 1 || check.getUTCDate() !== +d) return false
  const zone = resolveTimeZone(timeZone)
  const candidates = new Set([
    timeZoneOffsetMinutes(zone, wallAsUtc - 86400000),
    timeZoneOffsetMinutes(zone, wallAsUtc),
    timeZoneOffsetMinutes(zone, wallAsUtc + 86400000),
  ])
  return [...candidates].some((offset) => {
    const p = zonedParts(new Date(wallAsUtc - offset * 60000), zone)
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) === wallAsUtc
  })
}

/**
 * Convert a wall-clock time in `timeZone` ("2026-12-01T09:00", e.g. from a
 * datetime-local input) to the UTC ISO string the API expects.
 * Times that do not exist (skipped by a DST jump) move forward by the jump;
 * ambiguous times (repeated hour in autumn) resolve to the earlier instant.
 * Returns null for invalid input.
 */
export function zonedInputToUtcIso(localValue, timeZone) {
  const match = typeof localValue === 'string' ? LOCAL_INPUT.exec(localValue.trim()) : null
  if (!match) return null
  const [, y, mo, d, h, mi, s = '0'] = match
  if (+h > 23 || +mi > 59 || +s > 59) return null
  const zone = resolveTimeZone(timeZone)
  const wallAsUtc = Date.UTC(+y, +mo - 1, +d, +h, +mi, +s)
  const check = new Date(wallAsUtc)
  if (check.getUTCMonth() !== +mo - 1 || check.getUTCDate() !== +d) return null

  // Try the offsets in effect around this wall time and keep the earliest
  // instant that maps back to the same wall time.
  const candidates = new Set([
    timeZoneOffsetMinutes(zone, wallAsUtc - 86400000),
    timeZoneOffsetMinutes(zone, wallAsUtc),
    timeZoneOffsetMinutes(zone, wallAsUtc + 86400000),
  ])
  const matches = [...candidates]
    .map((offset) => wallAsUtc - offset * 60000)
    .filter((t) => {
      const p = zonedParts(new Date(t), zone)
      return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) === wallAsUtc
    })
    .sort((a, b) => a - b)
  if (matches.length > 0) return toUtcIso(matches[0])

  // Wall time skipped by a DST jump: use the offset before the jump.
  const before = timeZoneOffsetMinutes(zone, wallAsUtc - 86400000)
  return toUtcIso(wallAsUtc - before * 60000)
}
