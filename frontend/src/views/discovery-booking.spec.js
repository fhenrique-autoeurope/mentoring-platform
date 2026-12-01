import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App.vue'
import { createAppRouter } from '../router'
import { bookingKeyFor, clearBookingKeys, createBookings, newIdempotencyKey } from '../api/mentors'
import { useAuthStore } from '../stores/auth'

function json(status, body) {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const mentee = { id: 9, name: 'Bea', email: 'bea@example.com', role: 'mentee', timezone: 'Asia/Tokyo' }
const mentorUser = { id: 4, name: 'Ana Mentor', email: 'ana@example.com', role: 'mentor', timezone: 'Europe/Lisbon' }

const profile = {
  user_id: 4,
  name: 'Ana Mentor',
  role: 'mentor',
  bio: 'Backend',
  skills: ['vue'],
  experience_level: 'senior',
  links: [],
  avatar_url: null,
  hourly_price_cents: 4500,
  currency: 'EUR',
  timezone: 'Europe/Lisbon',
}

const s1 = { id: 1, mentor_id: 4, starts_at: '2026-12-08T13:00:00Z', ends_at: '2026-12-08T14:00:00Z', duration_minutes: 60, status: 'open', total_price_cents: 4500, currency: 'EUR' }
const s2 = { id: 2, mentor_id: 4, starts_at: '2026-12-08T14:00:00Z', ends_at: '2026-12-08T15:00:00Z', duration_minutes: 60, status: 'open', total_price_cents: 4500, currency: 'EUR' }
const s3 = { id: 3, mentor_id: 4, starts_at: '2026-12-09T09:00:00Z', ends_at: '2026-12-09T10:00:00Z', duration_minutes: 60, status: 'open', total_price_cents: 4500, currency: 'EUR' }
const page1 = { current_page: 1, last_page: 1 }

/** fetch mock: handlers keyed "METHOD /path" (no query string), receives (url, init). */
function routeFetch(routes) {
  return vi.fn(async (url, init = {}) => {
    const key = `${init.method ?? 'GET'} ${String(url).split('?')[0]}`
    const handler = routes[key]
    if (!handler) throw new Error(`unexpected ${key}`)
    return handler(url, init)
  })
}

async function mountAt(path) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const router = createAppRouter(createMemoryHistory())
  await router.push(path)
  const wrapper = mount(App, { global: { plugins: [pinia, router] }, attachTo: document.body })
  await flushPromises()
  return { wrapper, router }
}

async function until(wrapper, selector) {
  await vi.waitFor(() => expect(wrapper.find(selector).exists()).toBe(true))
  return wrapper.get(selector)
}

const button = (wrapper, text) => wrapper.findAll('button').find((b) => b.text().includes(text))

let wrapper
beforeEach(() => {
  sessionStorage.clear()
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
})
afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('mentor search', () => {
  const result = (over = {}) => ({
    data: [
      {
        user_id: 4,
        name: 'Ana Mentor',
        bio_excerpt: 'Backend developer',
        skills: ['vue', 'php'],
        experience_level: 'senior',
        avatar_url: null,
        hourly_price_cents: 4500,
        currency: 'EUR',
        timezone: 'Europe/Lisbon',
        next_slot_at: '2026-12-08T13:00:00Z',
        matching_slots_count: 3,
        slots: [s1],
      },
    ],
    links: {},
    meta: { current_page: 1, last_page: 1, total: 1 },
    filters: {},
    available_mentors_total: 5,
    ...over,
  })

  it('lists mentors for a guest with price, next time in the viewer zone and a profile link', async () => {
    const fetchMock = routeFetch({
      'GET /api/user': () => json(401, { message: 'Unauthenticated.' }),
      'GET /api/mentors': () => json(200, result()),
    })
    vi.stubGlobal('fetch', fetchMock)
    ;({ wrapper } = await mountAt('/mentors'))
    const list = await until(wrapper, '.mentor-list')
    expect(wrapper.text()).toContain('1 mentor found')
    expect(list.text()).toContain('Ana Mentor')
    expect(list.text()).toMatch(/€45\.00|45,00\s?€/)
    expect(list.text()).toContain('3 free times')
    expect(list.get('time').attributes('datetime')).toBe('2026-12-08T13:00:00Z')
    expect(list.get('a').attributes('href')).toBe('/users/4')
    expect(wrapper.findAll('.chip').map((c) => c.text())).toEqual(['vue', 'php'])
  })

  it('shows a free mentor as Free', async () => {
    vi.stubGlobal(
      'fetch',
      routeFetch({
        'GET /api/user': () => json(401, { message: 'Unauthenticated.' }),
        'GET /api/mentors': () => json(200, result({ data: [{ ...result().data[0], hourly_price_cents: 0 }] })),
      }),
    )
    ;({ wrapper } = await mountAt('/mentors'))
    const list = await until(wrapper, '.mentor-list')
    expect(list.text()).toContain('Free')
    expect(list.text()).not.toContain('per hour')
  })

  it('searches with the filters, keeps them in the URL, and sends days in the viewer time zone', async () => {
    const fetchMock = routeFetch({
      'GET /api/user': () => json(200, { data: mentee }),
      'GET /api/mentors': () => json(200, result()),
    })
    vi.stubGlobal('fetch', fetchMock)
    let router
    ;({ wrapper, router } = await mountAt('/mentors'))
    await until(wrapper, '.mentor-list')
    await wrapper.get('#skill').setValue('Vue, laravel')
    await wrapper.get('#max').setValue('50')
    await wrapper.get('#from').setValue('2026-12-09')
    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(router.currentRoute.value.query.skill).toBe('Vue, laravel'))
    await vi.waitFor(() => {
      const url = fetchMock.mock.calls.map(([u]) => String(u)).find((u) => u.includes('skill='))
      expect(url).toBeTruthy()
      const params = new URL(url, 'http://x').searchParams
      expect(params.get('skill')).toBe('vue,laravel')
      expect(params.get('max_price_cents')).toBe('5000')
      expect(params.get('from')).toBe('2026-12-08T15:00:00Z') // Tokyo midnight
    })
  })

  it('shows field errors and does not call the API for bad values', async () => {
    const fetchMock = routeFetch({
      'GET /api/user': () => json(401, { message: 'Unauthenticated.' }),
      'GET /api/mentors': () => json(200, result()),
    })
    vi.stubGlobal('fetch', fetchMock)
    ;({ wrapper } = await mountAt('/mentors'))
    await until(wrapper, '.mentor-list')
    const before = fetchMock.mock.calls.length
    await wrapper.get('#min').setValue('abc')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('#min').attributes('aria-invalid')).toBe('true')
    expect(wrapper.text()).toContain('Enter an amount')
    expect(fetchMock.mock.calls.length).toBe(before)
  })

  it('explains "nobody yet" and "no match" differently, and clears filters', async () => {
    let total = 0
    const fetchMock = routeFetch({
      'GET /api/user': () => json(401, { message: 'Unauthenticated.' }),
      'GET /api/mentors': () => json(200, result({ data: [], meta: { current_page: 1, last_page: 1, total: 0 }, available_mentors_total: total })),
    })
    vi.stubGlobal('fetch', fetchMock)
    ;({ wrapper } = await mountAt('/mentors'))
    expect((await until(wrapper, '.state--empty')).text()).toContain('No mentors are available yet')
    wrapper.unmount()
    total = 3
    let router
    ;({ wrapper, router } = await mountAt('/mentors?skill=rust'))
    const empty = await until(wrapper, '.state--empty')
    expect(empty.text()).toContain('No mentor matches these filters')
    await button(empty, 'Clear filters').trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe('/mentors'))
  })

  it('pages through results', async () => {
    const fetchMock = routeFetch({
      'GET /api/user': () => json(401, { message: 'Unauthenticated.' }),
      'GET /api/mentors': () => json(200, result({ meta: { current_page: 1, last_page: 2, total: 13 } })),
    })
    vi.stubGlobal('fetch', fetchMock)
    let router
    ;({ wrapper, router } = await mountAt('/mentors'))
    const pager = await until(wrapper, 'nav[aria-label="Pages of results"]')
    expect(pager.text()).toContain('Page 1 of 2')
    expect(button(pager, 'Previous').attributes('disabled')).toBeDefined()
    await button(pager, 'Next').trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.query.page).toBe('2'))
  })

  it('shows a retryable error', async () => {
    let fail = true
    vi.stubGlobal(
      'fetch',
      routeFetch({
        'GET /api/user': () => json(401, { message: 'Unauthenticated.' }),
        'GET /api/mentors': () => (fail ? json(500, { message: 'boom' }) : json(200, result())),
      }),
    )
    ;({ wrapper } = await mountAt('/mentors'))
    const err = await until(wrapper, '.state--error')
    expect(err.text()).toContain('We could not search mentors')
    fail = false
    await button(err, 'Try again').trigger('click')
    await until(wrapper, '.mentor-list')
  })
})

describe('choosing slots on a mentor profile', () => {
  function profileRoutes(user, slots = [s1, s2, s3], extra = {}) {
    return routeFetch({
      'GET /api/user': () => (user ? json(200, { data: user }) : json(401, { message: 'Unauthenticated.' })),
      'GET /api/users/4/profile': () => json(200, { data: profile }),
      'GET /api/mentors/4/slots': () => json(200, { data: slots, meta: page1 }),
      ...extra,
    })
  }

  it('lets a mentee tick back-to-back slots and shows length and price before review', async () => {
    vi.stubGlobal('fetch', profileRoutes(mentee))
    let router
    ;({ wrapper, router } = await mountAt('/users/4'))
    await until(wrapper, '.slot-choice')
    expect(wrapper.text()).toContain('Nothing chosen yet.')
    const boxes = wrapper.findAll('.slot-choice input')
    await boxes[0].setValue(true)
    expect(wrapper.text()).toContain('1 hour')
    expect(wrapper.text()).toMatch(/€45\.00|45,00\s?€/)
    await boxes[1].setValue(true)
    expect(wrapper.get('.booking-bar').text()).toContain('2 hours')
    expect(wrapper.get('.booking-bar').text()).toMatch(/€90\.00|90,00\s?€/)
    await button(wrapper, 'Review booking').trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe('/users/4/book?slots=1,2'))
  })

  it('names the group of time checkboxes and keeps the live region to the status text', async () => {
    vi.stubGlobal('fetch', profileRoutes(mentee))
    ;({ wrapper } = await mountAt('/users/4'))
    await until(wrapper, '.slot-choice')
    const group = wrapper.get('[role="group"][aria-label="Times you can book"]')
    expect(group.attributes('aria-describedby')).toBe('slot-help')
    expect(group.findAll('input[type="checkbox"]').length).toBe(3)
    // Not the same words as the section heading, so readers do not say "Open slots, group".
    expect(group.attributes('aria-labelledby')).toBeUndefined()
    expect(wrapper.get('#slots-title').text()).toBe('Open slots')
    // The live region wraps only the status text, not the Review button.
    const live = wrapper.get('.booking-bar [aria-live="polite"]')
    expect(live.find('button').exists()).toBe(false)
    expect(wrapper.get('.booking-bar').find('button').exists()).toBe(true)
  })

  it('does not make the list of times a group for guests and mentors', async () => {
    vi.stubGlobal('fetch', profileRoutes(null))
    ;({ wrapper } = await mountAt('/users/4'))
    await until(wrapper, '.slot-list')
    expect(wrapper.find('[role="group"]').exists()).toBe(false)
  })

  it('blocks slots with a gap and explains why', async () => {
    vi.stubGlobal('fetch', profileRoutes(mentee))
    ;({ wrapper } = await mountAt('/users/4'))
    await until(wrapper, '.slot-choice')
    const boxes = wrapper.findAll('.slot-choice input')
    await boxes[0].setValue(true)
    await boxes[2].setValue(true)
    expect(wrapper.get('.booking-bar').text()).toContain('without a gap')
    expect(button(wrapper, 'Review booking').attributes('disabled')).toBeDefined()
  })

  it('shows a free session as Free', async () => {
    vi.stubGlobal(
      'fetch',
      routeFetch({
        'GET /api/user': () => json(200, { data: mentee }),
        'GET /api/users/4/profile': () => json(200, { data: { ...profile, hourly_price_cents: 0 } }),
        'GET /api/mentors/4/slots': () => json(200, { data: [{ ...s1, total_price_cents: 0 }], meta: page1 }),
      }),
    )
    ;({ wrapper } = await mountAt('/users/4'))
    await until(wrapper, '.slot-choice')
    await wrapper.get('.slot-choice input').setValue(true)
    expect(wrapper.get('.booking-bar').text()).toContain('Free')
  })

  it('sends guests to log in, and mentors cannot book', async () => {
    vi.stubGlobal('fetch', profileRoutes(null))
    ;({ wrapper } = await mountAt('/users/4'))
    await until(wrapper, '.slot-list')
    expect(wrapper.find('.slot-choice').exists()).toBe(false)
    const login = wrapper.findAll('a').find((a) => a.text() === 'Log in to book a time')
    expect(login.attributes('href')).toContain('/login?redirect=/users/4')
    wrapper.unmount()

    vi.stubGlobal('fetch', profileRoutes({ ...mentorUser, id: 7 }))
    ;({ wrapper } = await mountAt('/users/4'))
    await until(wrapper, '.slot-list')
    expect(wrapper.text()).toContain('Only mentees can book a time.')
  })

  it('shows more times on request and an error if that fails', async () => {
    let second = 'fail'
    vi.stubGlobal(
      'fetch',
      routeFetch({
        'GET /api/user': () => json(200, { data: mentee }),
        'GET /api/users/4/profile': () => json(200, { data: profile }),
        'GET /api/mentors/4/slots': (url) =>
          String(url).includes('page=2')
            ? second === 'fail'
              ? json(500, { message: 'x' })
              : json(200, { data: [s3], meta: { current_page: 2, last_page: 2 } })
            : json(200, { data: [s1], meta: { current_page: 1, last_page: 2 } }),
      }),
    )
    ;({ wrapper } = await mountAt('/users/4'))
    await until(wrapper, '.slot-choice')
    await button(wrapper, 'Show more times').trigger('click')
    const err = await until(wrapper, '.state--error')
    second = 'ok'
    await button(err, 'Try again').trigger('click')
    await vi.waitFor(() => expect(wrapper.findAll('.slot-choice')).toHaveLength(2))
    expect(wrapper.text()).not.toContain('Show more times')
  })

  it('shows a retryable error when the slots cannot load, and a notice after a lost slot', async () => {
    let fail = true
    vi.stubGlobal(
      'fetch',
      routeFetch({
        'GET /api/user': () => json(200, { data: mentee }),
        'GET /api/users/4/profile': () => json(200, { data: profile }),
        'GET /api/mentors/4/slots': () => (fail ? json(500, { message: 'x' }) : json(200, { data: [s1], meta: page1 })),
      }),
    )
    ;({ wrapper } = await mountAt('/users/4?unavailable=1'))
    const err = await until(wrapper, '.state--error')
    fail = false
    await button(err, 'Try again').trigger('click')
    await until(wrapper, '.slot-choice')
    expect(wrapper.text()).toContain('That time is no longer available')
  })
})

describe('booking review and confirmation', () => {
  const routes = (over = {}) =>
    routeFetch({
      'GET /api/user': () => json(200, { data: mentee }),
      'GET /api/users/4/profile': () => json(200, { data: profile }),
      'GET /api/mentors/4/slots': () => json(200, { data: [s1, s2, s3], meta: page1 }),
      ...over,
    })

  it('shows mentor, times in the mentee zone, length and price, then confirms with an Idempotency-Key', async () => {
    const booked = [
      { id: 50, slot_id: 1, mentor_id: 4, mentee_id: 9, starts_at: s1.starts_at, ends_at: s1.ends_at, duration_minutes: 60, hourly_price_cents: 4500, total_price_cents: 4500, price_cents: 4500, currency: 'EUR', status: 'confirmed' },
      { id: 51, slot_id: 2, mentor_id: 4, mentee_id: 9, starts_at: s2.starts_at, ends_at: s2.ends_at, duration_minutes: 60, hourly_price_cents: 4500, total_price_cents: 4500, price_cents: 4500, currency: 'EUR', status: 'confirmed' },
    ]
    const fetchMock = routes({ 'POST /api/bookings': () => json(201, { data: booked }) })
    vi.stubGlobal('fetch', fetchMock)
    document.cookie = 'XSRF-TOKEN=t'
    ;({ wrapper } = await mountAt('/users/4/book?slots=2,1'))
    await until(wrapper, '#review-title')
    const text = wrapper.text()
    expect(text).toContain('Ana Mentor')
    expect(text).toContain('2 hours')
    expect(text).toContain('2 bookings')
    expect(text).toMatch(/€90\.00|90,00\s?€/)
    expect(text).toContain('No payment is taken')
    const times = wrapper.findAll('.summary-list-plain time')
    // 13:00 UTC is 22:00 in Tokyo; sorted by start although the query had 2,1.
    expect(times[0].attributes('datetime')).toBe(s1.starts_at)
    expect(times[0].text()).toMatch(/22:00|10:00\s?PM/)
    expect(times[0].text()).toContain('GMT+09:00')

    await button(wrapper, 'Confirm booking').trigger('click')
    await until(wrapper, '.alert--success')
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST' && String(init.body).includes('slot_ids'))
    expect(JSON.parse(post[1].body)).toEqual({ slot_ids: [1, 2] })
    expect(post[1].headers['Idempotency-Key']).toMatch(/\S{8,}/)
    expect(wrapper.text()).toContain('Your session is booked')
    expect(document.activeElement).toBe(wrapper.get('.alert--success').element)
    // Focus is how it is announced; a live role as well would read it twice.
    expect(wrapper.get('.alert--success').attributes('role')).toBeUndefined()
    expect(wrapper.text()).toMatch(/€90\.00|90,00\s?€/)
    const next = wrapper.findAll('a').find((a) => a.text() === 'View my sessions')
    expect(next.attributes('href')).toBe('/sessions')
  })

  it('returns the mentee to the choices when the slot was taken (409)', async () => {
    vi.stubGlobal(
      'fetch',
      routes({ 'POST /api/bookings': () => json(409, { message: 'That time was just booked.' }) }),
    )
    document.cookie = 'XSRF-TOKEN=t'
    let router
    ;({ wrapper, router } = await mountAt('/users/4/book?slots=1'))
    await until(wrapper, '#review-title')
    await button(wrapper, 'Confirm booking').trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('profile-public'))
    await until(wrapper, '.slot-choice')
    expect(wrapper.text()).toContain('That time is no longer available')
    // The flag is taken out of the URL, so a reload does not show the notice again.
    expect(router.currentRoute.value.query.unavailable).toBeUndefined()
  })

  it('goes back to the choices before confirming when a chosen slot is already gone', async () => {
    vi.stubGlobal('fetch', routes())
    let router
    ;({ wrapper, router } = await mountAt('/users/4/book?slots=1,99'))
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('profile-public'))
    await until(wrapper, '.alert--warning')
    expect(wrapper.text()).toContain('That time is no longer available')
  })

  it('goes back to the profile when no slot is given, or the profile is not a mentor', async () => {
    vi.stubGlobal('fetch', routes())
    let router
    ;({ wrapper, router } = await mountAt('/users/4/book?slots=abc'))
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('profile-public'))
    expect(router.currentRoute.value.query.unavailable).toBeUndefined()
    wrapper.unmount()

    vi.stubGlobal('fetch', routes({ 'GET /api/users/4/profile': () => json(200, { data: { ...profile, role: 'mentee' } }) }))
    ;({ wrapper, router } = await mountAt('/users/4/book?slots=1'))
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('profile-public'))
  })

  it('refuses slots that cannot be booked together, without calling the API', async () => {
    const fetchMock = routes()
    vi.stubGlobal('fetch', fetchMock)
    ;({ wrapper } = await mountAt('/users/4/book?slots=1,3'))
    const empty = await until(wrapper, '.state--empty')
    expect(empty.text()).toContain('cannot be booked together')
    expect(empty.text()).toContain('without a gap')
    expect(fetchMock.mock.calls.some(([, i]) => i?.method === 'POST' && !String(i.body).includes('XSRF'))).toBe(false)
  })

  it('keeps the review and shows the message on other errors, and can retry with the same key', async () => {
    let calls = 0
    const fetchMock = routes({
      'POST /api/bookings': () => (++calls === 1 ? json(422, { message: 'Over 3 hours.', errors: {} }) : json(201, { data: bookedFor(s1) })),
    })
    vi.stubGlobal('fetch', fetchMock)
    document.cookie = 'XSRF-TOKEN=t'
    ;({ wrapper } = await mountAt('/users/4/book?slots=1'))
    await until(wrapper, '#review-title')
    await button(wrapper, 'Confirm booking').trigger('click')
    const alert = await until(wrapper, '.alert--error')
    expect(alert.text()).toContain('Over 3 hours.')
    // The Confirm button was disabled while sending: focus goes to the message, not the page top.
    await vi.waitFor(() => expect(document.activeElement).toBe(alert.element))
    expect(alert.attributes('role')).toBeUndefined()
    expect(wrapper.find('#review-title').exists()).toBe(true)
    await button(wrapper, 'Confirm booking').trigger('click')
    await until(wrapper, '.alert--success')
    const keys = fetchMock.mock.calls
      .filter(([, i]) => i?.method === 'POST' && String(i.body).includes('slot_ids'))
      .map(([, i]) => i.headers['Idempotency-Key'])
    expect(keys).toHaveLength(2)
    expect(keys[0]).toBe(keys[1])
  })

  const bookedFor = (slot) => [
    { id: 90, slot_id: slot.id, mentor_id: 4, mentee_id: 9, starts_at: slot.starts_at, ends_at: slot.ends_at, duration_minutes: slot.duration_minutes, price_cents: 4500, currency: 'EUR', status: 'confirmed' },
  ]

  it('reloads the slots and uses a new key when ?slots= changes under the same component', async () => {
    const fetchMock = routes({ 'POST /api/bookings': () => json(201, { data: bookedFor(s2) }) })
    vi.stubGlobal('fetch', fetchMock)
    document.cookie = 'XSRF-TOKEN=t'
    let router
    ;({ wrapper, router } = await mountAt('/users/4/book?slots=1'))
    await until(wrapper, '#review-title')
    expect(wrapper.findAll('.summary-list-plain time')[0].attributes('datetime')).toBe(s1.starts_at)
    const firstKey = sessionStorage.getItem('booking-key:4:1')
    expect(firstKey).toBeTruthy()
    await router.push('/users/4/book?slots=2')
    await vi.waitFor(() =>
      expect(wrapper.findAll('.summary-list-plain time')[0].attributes('datetime')).toBe(s2.starts_at),
    )
    await button(wrapper, 'Confirm booking').trigger('click')
    await until(wrapper, '.alert--success')
    const post = fetchMock.mock.calls.find(([, i]) => i?.method === 'POST' && String(i.body).includes('slot_ids'))
    expect(JSON.parse(post[1].body)).toEqual({ slot_ids: [2] })
    // A different slot set gets its own key, and the key is forgotten once booked.
    expect(post[1].headers['Idempotency-Key']).not.toBe(firstKey)
    expect(sessionStorage.getItem('booking-key:4:2')).toBeNull()
  })

  it('reuses the key when the mentee comes back after a lost response, and forgets it once booked', async () => {
    let attempt = 0
    const fetchMock = routes({
      'POST /api/bookings': () => {
        if (++attempt === 1) throw new TypeError('network down')
        return json(201, { data: bookedFor(s1) })
      },
    })
    vi.stubGlobal('fetch', fetchMock)
    document.cookie = 'XSRF-TOKEN=t'
    ;({ wrapper } = await mountAt('/users/4/book?slots=1'))
    await until(wrapper, '#review-title')
    await button(wrapper, 'Confirm booking').trigger('click')
    await until(wrapper, '.alert--error')
    wrapper.unmount()
    ;({ wrapper } = await mountAt('/users/4/book?slots=1'))
    await until(wrapper, '#review-title')
    await button(wrapper, 'Confirm booking').trigger('click')
    await until(wrapper, '.alert--success')
    const keys = fetchMock.mock.calls
      .filter(([, i]) => i?.method === 'POST' && String(i.body).includes('slot_ids'))
      .map(([, i]) => i.headers['Idempotency-Key'])
    expect(keys).toHaveLength(2)
    expect(keys[0]).toBe(keys[1])
    expect(sessionStorage.getItem('booking-key:4:1')).toBeNull()
  })

  it('forgets the key after a real 409, so a later attempt starts clean', async () => {
    vi.stubGlobal('fetch', routes({ 'POST /api/bookings': () => json(409, { message: 'taken' }) }))
    document.cookie = 'XSRF-TOKEN=t'
    let router
    ;({ wrapper, router } = await mountAt('/users/4/book?slots=1'))
    await until(wrapper, '#review-title')
    expect(sessionStorage.getItem('booking-key:4:1')).toBeTruthy()
    await button(wrapper, 'Confirm booking').trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('profile-public'))
    expect(sessionStorage.getItem('booking-key:4:1')).toBeNull()
  })

  it('finds a chosen slot even when it is far down a long list (no page cap)', async () => {
    const far = { ...s1, id: 99 }
    const fetchMock = routes({
      'GET /api/mentors/4/slots': (url) => {
        const page = Number(new URL(url, 'http://x').searchParams.get('page') ?? 1)
        const data = page === 12 ? [far] : [{ ...s2, id: 1000 + page }]
        return json(200, { data, meta: { current_page: page, last_page: 12 } })
      },
    })
    vi.stubGlobal('fetch', fetchMock)
    ;({ wrapper } = await mountAt('/users/4/book?slots=99'))
    await until(wrapper, '#review-title')
    const pages = fetchMock.mock.calls.filter(([u]) => String(u).includes('/slots')).length
    expect(pages).toBe(12)
  })

  it('shows a 30 minute slot priced pro rata and sums per-slot rounding for several slots', async () => {
    const half = { ...s1, ends_at: '2026-12-08T13:30:00Z', duration_minutes: 30, total_price_cents: 2250 }
    vi.stubGlobal('fetch', routes({ 'GET /api/mentors/4/slots': () => json(200, { data: [half], meta: page1 }) }))
    ;({ wrapper } = await mountAt('/users/4/book?slots=1'))
    await until(wrapper, '#review-title')
    expect(wrapper.get('#review-title').element.closest('section').textContent).toMatch(/€22\.50|22,50\s?€/)
  })

  it('shows the API total on the review and on the confirmation (hourly rate is not the price)', async () => {
    const slot45 = { ...s1, ends_at: '2026-12-08T13:45:00Z', duration_minutes: 45, total_price_cents: 2500, currency: 'EUR' }
    const booked = [
      { id: 7, slot_id: 1, mentor_id: 4, mentee_id: 9, starts_at: slot45.starts_at, ends_at: slot45.ends_at, duration_minutes: 45, hourly_price_cents: 3333, total_price_cents: 2500, price_cents: 3333, currency: 'EUR', status: 'confirmed' },
    ]
    vi.stubGlobal(
      'fetch',
      routes({
        'GET /api/users/4/profile': () => json(200, { data: { ...profile, hourly_price_cents: 3333 } }),
        'GET /api/mentors/4/slots': () => json(200, { data: [slot45], meta: page1 }),
        'POST /api/bookings': () => json(201, { data: booked }),
      }),
    )
    document.cookie = 'XSRF-TOKEN=t'
    ;({ wrapper } = await mountAt('/users/4/book?slots=1'))
    await until(wrapper, '#review-title')
    const review = wrapper.get('#review-title').element.closest('section').textContent
    expect(review).toMatch(/€25\.00|25,00\s?€/)
    expect(review).toMatch(/€33\.33|33,33\s?€/)
    await button(wrapper, 'Confirm booking').trigger('click')
    await until(wrapper, '.alert--success')
    expect(wrapper.get('.alert--success').text()).toMatch(/€25\.00|25,00\s?€/)
    expect(wrapper.get('.alert--success').text()).not.toMatch(/33[.,]33/)
  })

  it('does not treat a replayed cancelled booking as booked, and books again with a new key', async () => {
    let calls = 0
    const cancelled = { ...bookedFor(s1)[0], status: 'cancelled', cancelled_at: '2026-12-01T00:00:00Z' }
    const fetchMock = routes({
      'POST /api/bookings': () => (++calls === 1 ? json(201, { data: [cancelled] }) : json(201, { data: bookedFor(s1) })),
    })
    vi.stubGlobal('fetch', fetchMock)
    document.cookie = 'XSRF-TOKEN=t'
    sessionStorage.setItem('booking-key:4:1', 'stale-key')
    ;({ wrapper } = await mountAt('/users/4/book?slots=1'))
    await until(wrapper, '#review-title')
    await button(wrapper, 'Confirm booking').trigger('click')
    const alert = await until(wrapper, '.alert--error')
    expect(alert.text()).toContain('cancelled')
    expect(wrapper.find('.alert--success').exists()).toBe(false)
    await button(wrapper, 'Confirm booking').trigger('click')
    await until(wrapper, '.alert--success')
    const keys = fetchMock.mock.calls
      .filter(([, i]) => i?.method === 'POST' && String(i.body).includes('slot_ids'))
      .map(([, i]) => i.headers['Idempotency-Key'])
    expect(keys[0]).toBe('stale-key')
    expect(keys[1]).not.toBe('stale-key')
  })

  it('shows no price (and never the hourly rate) when the booking has no total', async () => {
    const noTotal = [{ ...bookedFor(s1)[0], total_price_cents: undefined, hourly_price_cents: 3333, price_cents: 3333 }]
    vi.stubGlobal('fetch', routes({ 'POST /api/bookings': () => json(201, { data: noTotal }) }))
    document.cookie = 'XSRF-TOKEN=t'
    ;({ wrapper } = await mountAt('/users/4/book?slots=1'))
    await until(wrapper, '#review-title')
    await button(wrapper, 'Confirm booking').trigger('click')
    const ok = await until(wrapper, '.alert--success')
    expect(ok.text()).toContain('Booking confirmed')
    expect(wrapper.text()).not.toMatch(/33[.,]33/)
    expect(wrapper.text()).not.toContain('Price:')
  })

  it('ignores a late answer of an older load when the slots changed meanwhile', async () => {
    let releaseOld
    const old = new Promise((resolve) => {
      releaseOld = resolve
    })
    const fetchMock = routes({
      'GET /api/mentors/4/slots': async (url) => {
        // The first review (slot 1) is slow; the second (slot 2) is fast.
        if (!fetchMock.firstSeen) {
          fetchMock.firstSeen = true
          await old
          return json(200, { data: [s1], meta: page1 })
        }
        return json(200, { data: [s2], meta: page1 })
      },
    })
    vi.stubGlobal('fetch', fetchMock)
    let router
    ;({ wrapper, router } = await mountAt('/users/4/book?slots=1'))
    await router.push('/users/4/book?slots=2')
    await until(wrapper, '#review-title')
    releaseOld()
    await flushPromises()
    const times = wrapper.findAll('.summary-list-plain time')
    expect(times).toHaveLength(1)
    expect(times[0].attributes('datetime')).toBe(s2.starts_at)
    expect(sessionStorage.getItem('booking-key:4:1')).toBeNull()
    expect(sessionStorage.getItem('booking-key:4:2')).toBeTruthy()
  })

  it('shows no price when a slot has no total (never pro rata from the hourly rate)', async () => {
    const noTotal = { ...s1, total_price_cents: undefined, currency: undefined }
    vi.stubGlobal(
      'fetch',
      routes({ 'GET /api/mentors/4/slots': () => json(200, { data: [noTotal], meta: page1 }) }),
    )
    let router
    ;({ wrapper, router } = await mountAt('/users/4'))
    await until(wrapper, '.slot-choice')
    await wrapper.get('.slot-choice input').setValue(true)
    expect(wrapper.get('.booking-bar').text()).toContain('1 hour')
    expect(wrapper.get('.booking-bar').text()).not.toMatch(/€|45[.,]00/)
    await router.push('/users/4/book?slots=1')
    await until(wrapper, '#review-title')
    const review = wrapper.get('#review-title').element.closest('section').textContent
    expect(review).toContain('We could not load the price for these times.')
    expect(button(wrapper, 'Confirm booking').attributes('disabled')).toBeDefined()
    expect(review).not.toMatch(/45[.,]00/)
  })

  it('says the mentor has not set a price and does not let the mentee confirm', async () => {
    const fetchMock = routes({
      'GET /api/users/4/profile': () => json(200, { data: { ...profile, hourly_price_cents: null } }),
      'GET /api/mentors/4/slots': () =>
        json(200, { data: [{ ...s1, total_price_cents: undefined, currency: undefined }], meta: page1 }),
    })
    vi.stubGlobal('fetch', fetchMock)
    document.cookie = 'XSRF-TOKEN=t'
    ;({ wrapper } = await mountAt('/users/4/book?slots=1'))
    await until(wrapper, '#review-title')
    const review = wrapper.get('#review-title').element.closest('section').textContent
    expect(review).toContain('This mentor has not set a price yet.')
    const confirm = button(wrapper, 'Confirm booking')
    expect(confirm.attributes('disabled')).toBeDefined()
    await confirm.trigger('click')
    expect(fetchMock.mock.calls.some(([, i]) => i?.method === 'POST')).toBe(false)
  })

  it('shows a free booking as Free and a retryable load error', async () => {
    let fail = true
    vi.stubGlobal(
      'fetch',
      routes({
        'GET /api/users/4/profile': () =>
          fail ? json(500, { message: 'x' }) : json(200, { data: { ...profile, hourly_price_cents: 0 } }),
        'GET /api/mentors/4/slots': () => json(200, { data: [{ ...s1, total_price_cents: 0 }], meta: page1 }),
      }),
    )
    ;({ wrapper } = await mountAt('/users/4/book?slots=1'))
    const err = await until(wrapper, '.state--error')
    fail = false
    await button(err, 'Try again').trigger('click')
    await until(wrapper, '#review-title')
    expect(wrapper.get('#review-title').element.closest('section').textContent).toContain('Free')
  })

  it('needs a signed-in mentee', async () => {
    vi.stubGlobal('fetch', routes({ 'GET /api/user': () => json(401, { message: 'Unauthenticated.' }) }))
    let router
    ;({ wrapper, router } = await mountAt('/users/4/book?slots=1'))
    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.redirect).toBe('/users/4/book?slots=1')
  })
})

describe('stored booking keys', () => {
  it('are cleared by clearBookingKeys, on logout and when the session is cleared', async () => {
    bookingKeyFor(4, [1, 2])
    bookingKeyFor(5, [3])
    sessionStorage.setItem('other', 'keep')
    clearBookingKeys()
    expect(Object.keys(sessionStorage)).toEqual(['other'])

    setActivePinia(createPinia())
    const auth = useAuthStore()
    auth.user = mentee
    bookingKeyFor(4, [1])
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 204 })))
    document.cookie = 'XSRF-TOKEN=t'
    await auth.logout()
    expect(sessionStorage.getItem('booking-key:4:1')).toBeNull()

    bookingKeyFor(4, [1])
    auth.clear()
    expect(sessionStorage.getItem('booking-key:4:1')).toBeNull()
    expect(sessionStorage.getItem('other')).toBe('keep')
  })
})

describe('mentors api helpers', () => {
  it('createBookings sends the key header and unwraps the data', async () => {
    document.cookie = 'XSRF-TOKEN=t'
    const fetchMock = vi.fn(async () => json(201, { data: [{ id: 1 }] }))
    vi.stubGlobal('fetch', fetchMock)
    expect(await createBookings([1, 2], 'key-1')).toEqual([{ id: 1 }])
    expect(fetchMock.mock.calls[0][1].headers['Idempotency-Key']).toBe('key-1')
  })

  it('newIdempotencyKey is unique, also without crypto.randomUUID', () => {
    expect(newIdempotencyKey()).not.toBe(newIdempotencyKey())
    vi.stubGlobal('crypto', {})
    const a = newIdempotencyKey()
    expect(a).toMatch(/\S{10,}/)
    expect(a).not.toBe(newIdempotencyKey())
  })
})
