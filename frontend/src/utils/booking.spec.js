import { describe, expect, it } from 'vitest'
import {
  addDays,
  buildSearchParams,
  checkSelection,
  filtersFromQuery,
  filtersToQuery,
  bookingPrice,
  bookingTotalCents,
  parseSkills,
  sessionPriceCents,
  slotsPriceCents,
} from './booking'

const slot = (id, start, end, minutes = 60) => ({ id, starts_at: start, ends_at: end, duration_minutes: minutes })

describe('checkSelection', () => {
  it('needs at least one slot', () => {
    expect(checkSelection([]).ok).toBe(false)
  })

  it('accepts one slot and back-to-back slots, sorted by start', () => {
    const a = slot(1, '2026-12-08T10:00:00Z', '2026-12-08T11:00:00Z')
    const b = slot(2, '2026-12-08T11:00:00Z', '2026-12-08T12:30:00Z', 90)
    const result = checkSelection([b, a])
    expect(result.ok).toBe(true)
    expect(result.slots.map((s) => s.id)).toEqual([1, 2])
    expect(result.totalMinutes).toBe(150)
    expect(checkSelection([a]).ok).toBe(true)
  })

  it('rejects a gap between slots', () => {
    const a = slot(1, '2026-12-08T10:00:00Z', '2026-12-08T11:00:00Z')
    const b = slot(2, '2026-12-08T11:15:00Z', '2026-12-08T12:15:00Z')
    const result = checkSelection([a, b])
    expect(result.ok).toBe(false)
    expect(result.message).toContain('without a gap')
  })

  it('rejects more than 3 hours in a row, and allows exactly 3', () => {
    const slots = [0, 1, 2, 3].map((i) =>
      slot(i, `2026-12-08T${String(10 + i).padStart(2, '0')}:00:00Z`, `2026-12-08T${String(11 + i).padStart(2, '0')}:00:00Z`),
    )
    expect(checkSelection(slots.slice(0, 3)).ok).toBe(true)
    const over = checkSelection(slots)
    expect(over.ok).toBe(false)
    expect(over.message).toContain('at most 3 hours')
    expect(over.message).toContain('4 hours')
  })
})

describe('sessionPriceCents', () => {
  it('prices pro rata and rounds to whole cents', () => {
    expect(sessionPriceCents(4500, 60)).toBe(4500)
    expect(sessionPriceCents(4500, 90)).toBe(6750)
    expect(sessionPriceCents(1000, 20)).toBe(333)
    expect(sessionPriceCents(0, 60)).toBe(0)
  })

  it('returns null without a price', () => {
    expect(sessionPriceCents(null, 60)).toBeNull()
    expect(sessionPriceCents(undefined, 60)).toBeNull()
    expect(sessionPriceCents('abc', 60)).toBeNull()
  })
})

describe('slotsPriceCents and bookingPrice', () => {
  const twenty = (id) => ({ id, duration_minutes: 20 })

  it('sums the rounded price of each slot (3 x 20 min at 10.00 is 9.99)', () => {
    expect(slotsPriceCents(1000, [twenty(1), twenty(2), twenty(3)])).toBe(999)
    expect(sessionPriceCents(1000, 60)).toBe(1000)
  })

  it('prices a 30 minute slot pro rata', () => {
    expect(slotsPriceCents(4500, [{ duration_minutes: 30 }])).toBe(2250)
  })

  it('returns no price without an hourly price', () => {
    expect(slotsPriceCents(null, [twenty(1)])).toBeNull()
    expect(bookingPrice(null, 'EUR', [twenty(1)])).toEqual({ cents: null, text: '', fromApi: false })
  })

  it('gives the cents and the text, with Free for zero', () => {
    const { cents, text } = bookingPrice(4500, 'EUR', [{ duration_minutes: 60 }])
    expect(cents).toBe(4500)
    expect(text).toMatch(/€45\.00|45,00\s?€/)
    expect(bookingPrice(0, 'EUR', [{ duration_minutes: 60 }])).toMatchObject({ cents: 0, text: 'Free' })
  })
})

describe('API-provided totals', () => {
  it('adds up total_price_cents from the slots and computes nothing', () => {
    // 45 min at 33.33/h is 25.00 by the API; a client pro rata would give 2499.75 -> 2500 too,
    // so use values that differ from any local computation to prove they are read as sent.
    const slots = [{ duration_minutes: 45, total_price_cents: 2500 }, { duration_minutes: 45, total_price_cents: 2501 }]
    const result = bookingPrice(3333, 'EUR', slots)
    expect(result.cents).toBe(5001)
    expect(result.fromApi).toBe(true)
  })

  it('uses the API total of 0 as Free', () => {
    expect(bookingPrice(0, 'EUR', [{ duration_minutes: 60, total_price_cents: 0 }]).text).toBe('Free')
  })

  it('falls back to pro rata when some slot has no total', () => {
    const result = bookingPrice(4500, 'EUR', [{ duration_minutes: 60, total_price_cents: 4500 }, { duration_minutes: 30 }])
    expect(result.cents).toBe(6750)
    expect(result.fromApi).toBe(false)
  })

  it('reads the booking total and never falls back to the hourly rate', () => {
    expect(bookingTotalCents({ total_price_cents: 2500, price_cents: 3333 })).toBe(2500)
    // price_cents is the hourly rate: never a fallback for the total.
    expect(bookingTotalCents({ price_cents: 3333 })).toBeNull()
    expect(bookingTotalCents({ total_price_cents: '2500' })).toBeNull()
    expect(bookingTotalCents(null)).toBeNull()
    expect(bookingTotalCents({ total_price_cents: 0 })).toBe(0)
  })
})

describe('addDays', () => {
  it('crosses month and year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })
})

describe('parseSkills', () => {
  it('lowercases, trims and removes blanks and duplicates', () => {
    expect(parseSkills(' Vue,  laravel ,,VUE, career  growth')).toEqual(['vue', 'laravel', 'career growth'])
    expect(parseSkills(null)).toEqual([])
  })
})

describe('filters and the URL', () => {
  it('reads filters and page from the query, ignoring arrays and junk', () => {
    expect(filtersFromQuery({ skill: 'vue', min: ['5', '6'], page: '3', to: 7 })).toEqual({
      filters: { skill: 'vue', min: '5', max: '', from: '', to: '' },
      page: 3,
    })
    expect(filtersFromQuery({ page: 'x' }).page).toBe(1)
    expect(filtersFromQuery({ page: '0' }).page).toBe(1)
    expect(filtersFromQuery().page).toBe(1)
  })

  it('writes only filled filters and pages after the first', () => {
    expect(filtersToQuery({ skill: ' vue ', min: '', max: '50', from: '', to: '' })).toEqual({ skill: 'vue', max: '50' })
    expect(filtersToQuery({ skill: 'vue' }, 2)).toEqual({ skill: 'vue', page: '2' })
    expect(filtersToQuery({})).toEqual({})
  })
})

describe('buildSearchParams', () => {
  const zone = 'Asia/Tokyo'

  it('converts the filters to API params, with days in the viewer time zone', () => {
    const { params, errors } = buildSearchParams(
      { skill: 'Vue, Laravel', min: '10', max: '45,50', from: '2026-12-09', to: '2026-12-09' },
      { timeZone: zone, page: 2 },
    )
    expect(errors).toEqual({})
    expect(params).toEqual({
      page: 2,
      per_page: 12,
      skill: 'vue,laravel',
      min_price_cents: 1000,
      max_price_cents: 4550,
      from: '2026-12-08T15:00:00Z',
      to: '2026-12-09T15:00:00Z',
    })
  })

  it('leaves empty filters out', () => {
    const { params, errors } = buildSearchParams({}, { timeZone: zone })
    expect(errors).toEqual({})
    expect(params).toEqual({ page: undefined, per_page: 12 })
  })

  it('reports bad values per field', () => {
    const { errors } = buildSearchParams(
      { skill: 'a,b,c,d,e,f', min: 'abc', max: '1.234', from: '2026-02-30', to: 'tomorrow' },
      { timeZone: zone },
    )
    expect(Object.keys(errors).sort()).toEqual(['from', 'max', 'min', 'skill', 'to'])
  })

  it('rejects prices above what the API accepts (1,000,000 cents)', () => {
    expect(buildSearchParams({ max: '10000' }, { timeZone: zone }).errors).toEqual({})
    expect(buildSearchParams({ max: '10000.01' }, { timeZone: zone }).errors.max).toContain('up to 10000')
    const huge = buildSearchParams({ min: '9'.repeat(22) }, { timeZone: zone })
    expect(huge.errors.min).toContain('up to 10000')
  })

  it('rejects a window longer than 365 days', () => {
    expect(buildSearchParams({ from: '2026-01-01', to: '2026-12-31' }, { timeZone: zone }).errors).toEqual({})
    expect(buildSearchParams({ from: '2026-01-01', to: '2027-01-01' }, { timeZone: zone }).errors.to).toContain('365')
  })

  it('checks that ranges are in order', () => {
    expect(buildSearchParams({ min: '50', max: '10' }, { timeZone: zone }).errors.max).toContain('at least')
    expect(buildSearchParams({ from: '2026-12-10', to: '2026-12-09' }, { timeZone: zone }).errors.to).toContain('before')
  })
})
