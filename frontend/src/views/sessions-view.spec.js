import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App.vue'
import { createAppRouter } from '../router'

function json(status, body) {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const NOW = '2026-12-01T12:00:00Z'
const mentee = { id: 9, name: 'Bea', email: 'bea@example.com', role: 'mentee', timezone: 'Asia/Tokyo' }
const mentor = { id: 4, name: 'Ana Mentor', email: 'ana@example.com', role: 'mentor', timezone: 'Europe/Lisbon' }

const base = { slot_id: 1, mentor_id: 4, mentee_id: 9, currency: 'EUR', hourly_price_cents: 4500, price_cents: 4500 }
const upcoming = {
  ...base,
  id: 10,
  starts_at: '2026-12-10T13:00:00Z',
  ends_at: '2026-12-10T14:30:00Z',
  duration_minutes: 90,
  total_price_cents: 6750,
  status: 'confirmed',
  mentor: { id: 4, name: 'Ana Mentor' },
  mentee: { id: 9, name: 'Bea Mentee', bio: 'x' },
}
const soon = {
  ...upcoming,
  id: 11,
  starts_at: '2026-12-02T08:00:00Z', // 20 h ahead: inside the 24 h cutoff
  ends_at: '2026-12-02T09:00:00Z',
  duration_minutes: 60,
  total_price_cents: 4500,
}
const past = {
  ...upcoming,
  id: 12,
  starts_at: '2026-11-20T10:00:00Z',
  ends_at: '2026-11-20T11:00:00Z',
  duration_minutes: 60,
  total_price_cents: 0,
}
const cancelled = { ...upcoming, id: 13, starts_at: '2026-12-12T10:00:00Z', ends_at: '2026-12-12T11:00:00Z', status: 'cancelled' }

function list(data, last = 1, page = 1) {
  return json(200, { data, meta: { current_page: page, last_page: last } })
}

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
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(NOW) })
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
})
afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('my sessions (mentee)', () => {
  const routes = (over = {}) =>
    routeFetch({
      'GET /api/user': () => json(200, { data: mentee }),
      'GET /api/bookings': () => list([past, upcoming, soon, cancelled]),
      ...over,
    })

  it('lists upcoming and past sessions with the mentor, time in the viewer zone, duration and total price', async () => {
    vi.stubGlobal('fetch', routes())
    ;({ wrapper } = await mountAt('/sessions'))
    const up = await until(wrapper, 'ul[aria-label="Upcoming sessions"]')
    const items = up.findAll('li.session')
    expect(items).toHaveLength(2)
    // soonest first
    expect(items[0].text()).toContain('1 hour')
    expect(items[1].text()).toContain('Ana Mentor')
    expect(items[1].text()).toContain('1 h 30 min')
    expect(items[1].text()).toMatch(/€67\.50|67,50\s?€/)
    const time = items[1].get('time')
    expect(time.attributes('datetime')).toBe('2026-12-10T13:00:00Z')
    expect(time.text()).toContain('10:00') // 13:00 UTC is 22:00 in Tokyo
    expect(time.text()).toMatch(/22:00|10:00\s?PM/)
    expect(items[1].get('a').attributes('href')).toBe('/users/4')

    const pastList = wrapper.get('ul[aria-label="Past and cancelled sessions"]')
    const pastItems = pastList.findAll('li.session')
    expect(pastItems.map((li) => li.find('.badge').text())).toEqual(['Cancelled', 'Done'])
    expect(pastItems[1].text()).toContain('Free')
    expect(wrapper.text()).toContain('Asia/Tokyo')
  })

  it('shows the explanation before cancelling, then cancels and reflects the result', async () => {
    let cancelledNow = false
    const fetchMock = routes({
      'GET /api/bookings': () => list(cancelledNow ? [past, { ...upcoming, status: 'cancelled' }, soon] : [past, upcoming, soon]),
      'DELETE /api/bookings/10': () => {
        cancelledNow = true
        return json(204)
      },
    })
    vi.stubGlobal('fetch', fetchMock)
    document.cookie = 'XSRF-TOKEN=t'
    ;({ wrapper } = await mountAt('/sessions'))
    await until(wrapper, 'ul[aria-label="Upcoming sessions"]')
    // The session inside the cutoff has no cancel action and says why.
    const soonItem = wrapper.findAll('li.session')[0]
    expect(soonItem.find('button').exists()).toBe(false)
    expect(soonItem.text()).toContain('less than 24 hours')

    await button(wrapper, 'Cancel session').trigger('click')
    const panel = await until(wrapper, '[role="group"]')
    expect(panel.text()).toContain('Cancel this session with Ana Mentor on')
    expect(panel.text()).toMatch(/10:00|10:00\s?PM|22:00/)
    expect(panel.text()).toContain('becomes free again')
    expect(panel.text()).toContain('up to 24 hours before')
    expect(panel.text()).toContain('no message is sent')
    expect(fetchMock.mock.calls.some(([, i]) => i?.method === 'DELETE')).toBe(false)
    expect(document.activeElement).toBe(panel.element)

    await button(wrapper, 'Yes, cancel the session').trigger('click')
    await vi.waitFor(() => expect(wrapper.text()).toContain('was cancelled'))
    expect(wrapper.get('.alert--success').text()).toContain('Ana Mentor')
    expect(fetchMock.mock.calls.filter(([, i]) => i?.method === 'DELETE')).toHaveLength(1)
    // The list was refreshed: the session moved to past, as cancelled.
    const pastItems = wrapper.get('ul[aria-label="Past and cancelled sessions"]').findAll('li.session')
    expect(pastItems.some((li) => li.find('.badge').text() === 'Cancelled')).toBe(true)
  })

  it('gives each Cancel button its own name (mentor and time), so several sessions can be told apart', async () => {
    vi.stubGlobal('fetch', routes({ 'GET /api/bookings': () => list([upcoming, { ...upcoming, id: 14, starts_at: '2026-12-11T13:00:00Z', ends_at: '2026-12-11T14:00:00Z' }]) }))
    ;({ wrapper } = await mountAt('/sessions'))
    await until(wrapper, 'ul[aria-label="Upcoming sessions"]')
    const names = wrapper
      .findAll('button')
      .filter((b) => b.text().startsWith('Cancel session'))
      .map((b) => b.text().replace(/\s+/g, ' '))
    expect(names).toHaveLength(2)
    expect(new Set(names).size).toBe(2)
    expect(names[0]).toContain('Ana Mentor')
    expect(names[0]).toMatch(/Dec 10|10 Dec/)
  })

  it('returns keyboard focus to the Cancel button after "Keep the session"', async () => {
    vi.stubGlobal('fetch', routes({ 'GET /api/bookings': () => list([upcoming]) }))
    ;({ wrapper } = await mountAt('/sessions'))
    await until(wrapper, 'ul[aria-label="Upcoming sessions"]')
    await button(wrapper, 'Cancel session').trigger('click')
    await until(wrapper, '[role="group"]')
    await button(wrapper, 'Keep the session').trigger('click')
    await flushPromises()
    expect(document.activeElement).toBe(button(wrapper, 'Cancel session').element)
  })

  it('moves focus to the result message after cancelling, and to the error after a refusal', async () => {
    let refuse = false
    const fetchMock = routes({
      'GET /api/bookings': () => list([upcoming]),
      'DELETE /api/bookings/10': () => (refuse ? json(409, { message: 'Too late to cancel.' }) : json(204)),
    })
    vi.stubGlobal('fetch', fetchMock)
    document.cookie = 'XSRF-TOKEN=t'
    ;({ wrapper } = await mountAt('/sessions'))
    await until(wrapper, 'ul[aria-label="Upcoming sessions"]')
    await button(wrapper, 'Cancel session').trigger('click')
    await until(wrapper, '[role="group"]')
    await button(wrapper, 'Yes, cancel the session').trigger('click')
    const ok = await until(wrapper, '.alert--success')
    await vi.waitFor(() => expect(document.activeElement).toBe(ok.element))
    expect(ok.attributes('role')).toBeUndefined() // focus announces it once; no live role on top

    wrapper.unmount()
    refuse = true
    ;({ wrapper } = await mountAt('/sessions'))
    await until(wrapper, 'ul[aria-label="Upcoming sessions"]')
    await button(wrapper, 'Cancel session').trigger('click')
    await until(wrapper, '[role="group"]')
    await button(wrapper, 'Yes, cancel the session').trigger('click')
    const bad = await until(wrapper, '.alert--error')
    await vi.waitFor(() => expect(document.activeElement).toBe(bad.element))
    expect(bad.attributes('role')).toBeUndefined()
  })

  it('lets the user keep the session without calling the API', async () => {
    const fetchMock = routes()
    vi.stubGlobal('fetch', fetchMock)
    ;({ wrapper } = await mountAt('/sessions'))
    await until(wrapper, 'ul[aria-label="Upcoming sessions"]')
    await button(wrapper, 'Cancel session').trigger('click')
    await until(wrapper, '[role="group"]')
    await button(wrapper, 'Keep the session').trigger('click')
    expect(wrapper.find('[role="group"]').exists()).toBe(false)
    expect(fetchMock.mock.calls.some(([, i]) => i?.method === 'DELETE')).toBe(false)
  })

  it('shows the server reason and refreshes when the cancellation is refused (409)', async () => {
    let loads = 0
    const fetchMock = routes({
      'GET /api/bookings': () => (++loads, list([upcoming])),
      'DELETE /api/bookings/10': () => json(409, { message: 'Sessions can only be cancelled up to 24 hours before they start.' }),
    })
    vi.stubGlobal('fetch', fetchMock)
    document.cookie = 'XSRF-TOKEN=t'
    ;({ wrapper } = await mountAt('/sessions'))
    await until(wrapper, 'ul[aria-label="Upcoming sessions"]')
    await button(wrapper, 'Cancel session').trigger('click')
    await until(wrapper, '[role="group"]')
    await button(wrapper, 'Yes, cancel the session').trigger('click')
    const alert = await until(wrapper, '.alert--error')
    expect(alert.text()).toContain('up to 24 hours before')
    expect(wrapper.find('.alert--success').exists()).toBe(false)
    await vi.waitFor(() => expect(loads).toBe(2))
    expect(wrapper.find('[role="group"]').exists()).toBe(false)
  })

  it('shows an error, and keeps the old list, when the refresh after a cancel fails', async () => {
    let loads = 0
    const fetchMock = routes({
      'GET /api/bookings': () => (++loads === 1 ? list([upcoming]) : loads === 2 ? json(500, { message: 'x' }) : list([upcoming])),
      'DELETE /api/bookings/10': () => json(204),
    })
    vi.stubGlobal('fetch', fetchMock)
    document.cookie = 'XSRF-TOKEN=t'
    ;({ wrapper } = await mountAt('/sessions'))
    await until(wrapper, 'ul[aria-label="Upcoming sessions"]')
    await button(wrapper, 'Cancel session').trigger('click')
    await until(wrapper, '[role="group"]')
    await button(wrapper, 'Yes, cancel the session').trigger('click')
    const warning = await until(wrapper, '.alert--warning[role="alert"]')
    expect(warning.text()).toContain('could not refresh your sessions')
    expect(wrapper.find('li.session').exists()).toBe(true)
    await button(warning, 'Try again').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('.alert--warning[role="alert"]').exists()).toBe(false))
  })

  it('says "no bookings yet" with a way forward when there are none', async () => {
    vi.stubGlobal('fetch', routes({ 'GET /api/bookings': () => list([]) }))
    ;({ wrapper } = await mountAt('/sessions'))
    const empty = await until(wrapper, '.state--empty')
    expect(empty.text()).toContain('You have no bookings yet')
    expect(empty.get('a').attributes('href')).toBe('/mentors')
    expect(wrapper.text()).not.toContain('Upcoming')
  })

  it('tells "no upcoming" and "no past" apart', async () => {
    vi.stubGlobal('fetch', routes({ 'GET /api/bookings': () => list([past]) }))
    ;({ wrapper } = await mountAt('/sessions'))
    await until(wrapper, '#upcoming-title')
    expect(wrapper.text()).toContain('No upcoming sessions')
    expect(wrapper.text()).not.toContain('No past sessions yet')
    wrapper.unmount()

    vi.stubGlobal('fetch', routes({ 'GET /api/bookings': () => list([upcoming]) }))
    ;({ wrapper } = await mountAt('/sessions'))
    await until(wrapper, '#past-title')
    expect(wrapper.text()).toContain('No past sessions yet')
    expect(wrapper.text()).not.toContain('No upcoming sessions')
  })

  it('shows a retryable error', async () => {
    let fail = true
    vi.stubGlobal('fetch', routes({ 'GET /api/bookings': () => (fail ? json(500, { message: 'x' }) : list([upcoming])) }))
    ;({ wrapper } = await mountAt('/sessions'))
    const err = await until(wrapper, '.state--error')
    expect(err.text()).toContain('We could not load your sessions')
    fail = false
    await button(err, 'Try again').trigger('click')
    await until(wrapper, 'ul[aria-label="Upcoming sessions"]')
  })

  it('follows pagination to the last page', async () => {
    const fetchMock = routes({
      'GET /api/bookings': (url) =>
        String(url).includes('page=2') ? list([{ ...past, id: 20 }], 2, 2) : list([upcoming], 2, 1),
    })
    vi.stubGlobal('fetch', fetchMock)
    ;({ wrapper } = await mountAt('/sessions'))
    await until(wrapper, 'ul[aria-label="Past and cancelled sessions"]')
    expect(fetchMock.mock.calls.filter(([u]) => String(u).startsWith('/api/bookings')).length).toBe(2)
  })

  it('shows no price when the booking has no total (never the hourly rate)', async () => {
    const noTotal = { ...upcoming, total_price_cents: undefined }
    vi.stubGlobal('fetch', routes({ 'GET /api/bookings': () => list([noTotal]) }))
    ;({ wrapper } = await mountAt('/sessions'))
    const item = await until(wrapper, 'li.session')
    expect(item.text()).toContain('1 h 30 min')
    expect(item.text()).not.toMatch(/45[.,]00|€/)
  })

  it('marks a running session as in progress, without a cancel action', async () => {
    const running = { ...upcoming, id: 30, starts_at: '2026-12-01T11:30:00Z', ends_at: '2026-12-01T12:30:00Z', duration_minutes: 60 }
    vi.stubGlobal('fetch', routes({ 'GET /api/bookings': () => list([running]) }))
    ;({ wrapper } = await mountAt('/sessions'))
    const item = await until(wrapper, 'li.session')
    expect(item.text()).toContain('In progress')
    expect(item.find('button').exists()).toBe(false)
  })
})

describe('a page left open', () => {
  afterEach(() => vi.useRealTimers())

  it('removes the Cancel button when the cutoff passes, and closes an open explanation', async () => {
    vi.useRealTimers()
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: new Date(NOW) })
    // starts 25 h after NOW: cancellable now, not after another 2 hours
    const edge = { ...upcoming, id: 40, starts_at: '2026-12-02T13:00:00Z', ends_at: '2026-12-02T14:00:00Z' }
    vi.stubGlobal('fetch', routeFetch({
      'GET /api/user': () => json(200, { data: mentee }),
      'GET /api/bookings': () => list([edge]),
    }))
    ;({ wrapper } = await mountAt('/sessions'))
    await until(wrapper, 'li.session')
    expect(button(wrapper, 'Cancel session')).toBeTruthy()
    await button(wrapper, 'Cancel session').trigger('click')
    await until(wrapper, '[role="group"]')

    vi.setSystemTime(new Date('2026-12-01T14:00:00Z')) // 23 h before the start
    vi.advanceTimersByTime(30_000)
    await flushPromises()
    expect(wrapper.find('[role="group"]').exists()).toBe(false)
    expect(button(wrapper, 'Cancel session')).toBeUndefined()
    expect(wrapper.text()).toContain('less than 24 hours')
  })

  it('also refreshes when the tab gets focus again, and stops ticking after unmount', async () => {
    vi.useRealTimers()
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: new Date(NOW) })
    const edge = { ...upcoming, id: 41, starts_at: '2026-12-02T13:00:00Z', ends_at: '2026-12-02T14:00:00Z' }
    vi.stubGlobal('fetch', routeFetch({
      'GET /api/user': () => json(200, { data: mentee }),
      'GET /api/bookings': () => list([edge]),
    }))
    ;({ wrapper } = await mountAt('/sessions'))
    await until(wrapper, 'li.session')
    vi.setSystemTime(new Date('2026-12-01T14:00:00Z'))
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(button(wrapper, 'Cancel session')).toBeUndefined()
    const clear = vi.spyOn(globalThis, 'clearInterval')
    wrapper.unmount()
    wrapper = null
    expect(clear).toHaveBeenCalled()
  })
})

describe('the cutoff passing on a page left open (focus)', () => {
  afterEach(() => vi.useRealTimers())

  const edge = { ...upcoming, id: 50, starts_at: '2026-12-02T13:00:00Z', ends_at: '2026-12-02T14:00:00Z' }
  const setup = async () => {
    vi.useRealTimers()
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: new Date(NOW) })
    vi.stubGlobal('fetch', routeFetch({
      'GET /api/user': () => json(200, { data: mentee }),
      'GET /api/bookings': () => list([edge]),
    }))
    ;({ wrapper } = await mountAt('/sessions'))
    await until(wrapper, 'li.session')
    await button(wrapper, 'Cancel session').trigger('click')
    await until(wrapper, '[role="group"]')
  }

  it('does not move focus unprompted when it was somewhere else; the message is announced instead', async () => {
    await setup()
    const elsewhere = document.createElement('button')
    document.body.appendChild(elsewhere)
    elsewhere.focus()
    vi.setSystemTime(new Date('2026-12-01T14:00:00Z'))
    vi.advanceTimersByTime(30_000)
    await flushPromises()
    expect(wrapper.find('[role="group"]').exists()).toBe(false)
    expect(document.activeElement).toBe(elsewhere) // not stolen
    const msg = wrapper.get('.alert--error')
    expect(msg.text()).toContain('less than 24 hours')
    expect(msg.attributes('role')).toBe('alert') // announced as a live message
    elsewhere.remove()
  })

  it('moves focus to the message only when the focused panel disappears', async () => {
    await setup()
    const panel = wrapper.get('[role="group"]').element
    panel.focus()
    expect(document.activeElement).toBe(panel)
    vi.setSystemTime(new Date('2026-12-01T14:00:00Z'))
    vi.advanceTimersByTime(30_000)
    await flushPromises()
    const msg = wrapper.get('.alert--error')
    await vi.waitFor(() => expect(document.activeElement).toBe(msg.element))
    expect(msg.attributes('role')).toBeUndefined() // focused: read once
  })
})

describe('my sessions (mentor)', () => {
  it('uses the mentor endpoint, shows the mentee and the same cancel flow', async () => {
    const fetchMock = routeFetch({
      'GET /api/user': () => json(200, { data: mentor }),
      'GET /api/me/bookings': () => list([upcoming]),
      'DELETE /api/bookings/10': () => json(204),
    })
    vi.stubGlobal('fetch', fetchMock)
    document.cookie = 'XSRF-TOKEN=t'
    ;({ wrapper } = await mountAt('/sessions'))
    const item = await until(wrapper, 'li.session')
    expect(item.text()).toContain('Bea Mentee')
    expect(item.get('a').attributes('href')).toBe('/users/9')
    await button(wrapper, 'Cancel session').trigger('click')
    const panel = await until(wrapper, '[role="group"]')
    expect(panel.text()).toContain('The mentee sees it as cancelled')
    await button(wrapper, 'Yes, cancel the session').trigger('click')
    await vi.waitFor(() => expect(wrapper.text()).toContain('was cancelled'))
    expect(fetchMock.mock.calls.some(([u]) => String(u).startsWith('/api/bookings?'))).toBe(false)
  })

  it('has its own empty state pointing to the agenda', async () => {
    vi.stubGlobal(
      'fetch',
      routeFetch({ 'GET /api/user': () => json(200, { data: mentor }), 'GET /api/me/bookings': () => list([]) }),
    )
    ;({ wrapper } = await mountAt('/sessions'))
    const empty = await until(wrapper, '.state--empty')
    expect(empty.text()).toContain('a mentee books')
    expect(empty.get('a').attributes('href')).toBe('/agenda')
  })
})

describe('sessions access', () => {
  it('sends guests to log in and offers the link to signed-in users', async () => {
    vi.stubGlobal('fetch', routeFetch({ 'GET /api/user': () => json(401, { message: 'Unauthenticated.' }) }))
    let router
    ;({ wrapper, router } = await mountAt('/sessions'))
    expect(router.currentRoute.value.name).toBe('login')
    wrapper.unmount()

    vi.stubGlobal(
      'fetch',
      routeFetch({ 'GET /api/user': () => json(200, { data: mentee }), 'GET /api/bookings': () => list([]) }),
    )
    ;({ wrapper } = await mountAt('/'))
    expect(wrapper.findAll('nav a').some((a) => a.text() === 'My sessions' && a.attributes('href') === '/sessions')).toBe(true)
  })
})
