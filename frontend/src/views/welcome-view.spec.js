import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App.vue'
import { createAppRouter } from '../router'
import { handleSessionEnded } from '../router/sessionEnded'

function json(status, body) {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const mentor = { id: 4, name: 'Ana Mentor', email: 'ana@example.com', role: 'mentor', timezone: 'Europe/Lisbon' }
const mentee = { id: 9, name: 'Bea', email: 'bea@example.com', role: 'mentee', timezone: 'Asia/Tokyo' }
const profile = (missing) => json(200, { data: { user_id: 4, missing_fields: missing } })
const slots = (total) => json(200, { data: [], meta: { current_page: 1, last_page: 1, total } })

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

let wrapper
beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
})
afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('welcome: session ended and availability', () => {
  it('asks only for OPEN slots that have not started, and says so', async () => {
    const fetchMock = routeFetch({
      'GET /api/user': () => json(200, { data: mentor }),
      'GET /api/profile': () => profile([]),
      'GET /api/me/slots': () => slots(0),
    })
    vi.stubGlobal('fetch', fetchMock)
    ;({ wrapper } = await mountAt('/welcome'))
    await until(wrapper, 'ol[aria-label="Steps"]')
    const call = fetchMock.mock.calls.map(([u]) => new URL(String(u), 'http://x')).find((u) => u.pathname === '/api/me/slots')
    expect(call.searchParams.get('status')).toBe('open')
    expect(Date.parse(call.searchParams.get('from'))).toBeGreaterThan(Date.now() - 60_000)
    expect(wrapper.text()).toContain('at least one open time in the future')
    // No open future slot (only booked or past ones exist): the step is not done.
    expect(wrapper.findAll('ol[aria-label="Steps"] > li')[2].get('.badge').text()).toBe('To do')
  })

  it('sends the user to login with the "session ended" notice when the progress call gets a 401', async () => {
    vi.stubGlobal(
      'fetch',
      routeFetch({
        'GET /api/user': () => json(200, { data: mentee }),
        'GET /api/profile': () => json(401, { message: 'Unauthenticated.' }),
      }),
    )
    const pinia = createPinia()
    setActivePinia(pinia)
    const router = createAppRouter(createMemoryHistory())
    const stop = handleSessionEnded(pinia, router)
    await router.push('/welcome')
    wrapper = mount(App, { global: { plugins: [pinia, router] }, attachTo: document.body })
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('login'))
    expect(router.currentRoute.value.query).toEqual({ redirect: '/welcome', expired: '1' })
    await flushPromises()
    expect(wrapper.text()).toContain('Your session ended')
    stop()
  })

  it('does nothing for a 401 when nobody was signed in', async () => {
    vi.stubGlobal('fetch', routeFetch({ 'GET /api/user': () => json(401, { message: 'Unauthenticated.' }) }))
    const pinia = createPinia()
    setActivePinia(pinia)
    const router = createAppRouter(createMemoryHistory())
    const stop = handleSessionEnded(pinia, router)
    await router.push('/')
    wrapper = mount(App, { global: { plugins: [pinia, router] }, attachTo: document.body })
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('home')
    stop()
  })
})

describe('welcome / first-run checklist', () => {
  it('guides a new mentor: profile essentials, price, first slot, with progress and what is missing', async () => {
    vi.stubGlobal(
      'fetch',
      routeFetch({
        'GET /api/user': () => json(200, { data: mentor }),
        'GET /api/profile': () => profile(['bio', 'skills', 'experience_level', 'links', 'avatar_url', 'hourly_price_cents']),
        'GET /api/me/slots': () => slots(0),
      }),
    )
    ;({ wrapper } = await mountAt('/welcome'))
    await until(wrapper, 'ol[aria-label="Steps"]')
    const steps = wrapper.findAll('ol[aria-label="Steps"] > li')
    expect(steps.map((li) => li.get('h2').text().replace(/\s+/g, ' '))).toEqual([
      'Step 1. Profile essentials To do',
      'Step 2. Hourly price To do',
      'Step 3. First availability To do',
    ])
    expect(steps[0].text()).toContain('Still to add: Bio, Skills, Experience level.')
    expect(steps[0].get('a').attributes('href')).toBe('/profile')
    expect(steps[2].get('a').attributes('href')).toBe('/agenda')
    expect(wrapper.get('[role="status"]').text()).toContain('0 of 3 steps done')
    expect(wrapper.get('progress').attributes('max')).toBe('3')
    // The progress card is a named region (a section labelled by its heading), not a bare div.
    const card = wrapper.get('section[aria-labelledby="progress-title"]')
    expect(card.element.tagName).toBe('SECTION')
    expect(wrapper.get('#progress-title').text()).toBe('Your progress')
    expect(wrapper.text()).toContain('Optional, skip if you like: avatar and links can be added later')
    expect(wrapper.find('.alert--success').exists()).toBe(false)
    expect(wrapper.findAll('main a').find((a) => a.text() === 'Skip for now').attributes('href')).toBe('/')
  })

  it('shows progress as the mentor completes steps, and the first open step is the primary action', async () => {
    vi.stubGlobal(
      'fetch',
      routeFetch({
        'GET /api/user': () => json(200, { data: mentor }),
        'GET /api/profile': () => profile(['links']),
        'GET /api/me/slots': () => slots(0),
      }),
    )
    ;({ wrapper } = await mountAt('/welcome'))
    await until(wrapper, 'ol[aria-label="Steps"]')
    expect(wrapper.get('[role="status"]').text()).toContain('2 of 3 steps done')
    const steps = wrapper.findAll('ol[aria-label="Steps"] > li')
    expect(steps.map((li) => li.get('.badge').text())).toEqual(['Done', 'Done', 'To do'])
    expect(steps[2].get('a').classes()).toContain('btn--primary')
    expect(steps[0].get('a').classes()).not.toContain('btn--primary')
  })

  it('celebrates a finished mentor setup without implying a booking, and leads to the public profile', async () => {
    vi.stubGlobal(
      'fetch',
      routeFetch({
        'GET /api/user': () => json(200, { data: mentor }),
        'GET /api/profile': () => profile(['avatar_url']),
        'GET /api/me/slots': () => slots(2),
      }),
    )
    ;({ wrapper } = await mountAt('/welcome'))
    const done = await until(wrapper, '.alert--success')
    expect(done.text()).toContain('You are all set up.')
    expect(done.text()).toContain('Nothing is booked yet')
    expect(done.text()).not.toMatch(/you have a booking|booked with/i)
    const hrefs = done.findAll('a').map((a) => a.attributes('href'))
    expect(hrefs).toEqual(['/users/4', '/agenda'])
    expect(wrapper.get('[role="status"]').text()).toContain('3 of 3 steps done')
  })

  it('guides a mentee to the essentials and then to mentor discovery, with no price or slots step', async () => {
    const fetchMock = routeFetch({
      'GET /api/user': () => json(200, { data: mentee }),
      'GET /api/profile': () => profile(['bio', 'skills', 'experience_level']),
    })
    vi.stubGlobal('fetch', fetchMock)
    ;({ wrapper } = await mountAt('/welcome'))
    await until(wrapper, 'ol[aria-label="Steps"]')
    const steps = wrapper.findAll('ol[aria-label="Steps"] > li')
    expect(steps.map((li) => li.get('h2').text().replace(/\s+/g, ' '))).toEqual([
      'Step 1. Profile essentials To do',
      'Step 2. Find a mentor Next',
    ])
    expect(wrapper.get('[role="status"]').text()).toContain('0 of 1 step done')
    expect(steps[1].get('a').attributes('href')).toBe('/mentors')
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/api/me/slots'))).toBe(false)
  })

  it('leads a mentee with a ready profile to find mentors, and says nothing is booked', async () => {
    vi.stubGlobal(
      'fetch',
      routeFetch({ 'GET /api/user': () => json(200, { data: mentee }), 'GET /api/profile': () => profile([]) }),
    )
    ;({ wrapper } = await mountAt('/welcome'))
    const done = await until(wrapper, '.alert--success')
    expect(done.text()).toContain('Nothing is booked yet')
    expect(done.get('a').attributes('href')).toBe('/mentors')
    expect(wrapper.text()).not.toContain('Optional, skip')
  })

  it('shows a retryable error, with a way to go on, when progress cannot be loaded', async () => {
    let fail = true
    vi.stubGlobal(
      'fetch',
      routeFetch({
        'GET /api/user': () => json(200, { data: mentee }),
        'GET /api/profile': () => (fail ? json(500, { message: 'x' }) : profile([])),
      }),
    )
    ;({ wrapper } = await mountAt('/welcome'))
    const err = await until(wrapper, '.state--error')
    expect(err.text()).toContain('We could not load your progress')
    expect(wrapper.find('a[href="/profile"]').exists()).toBe(true)
    expect(wrapper.find('a[href="/mentors"]').exists()).toBe(true)
    fail = false
    await err.get('button').trigger('click')
    await until(wrapper, '.alert--success')
    expect(wrapper.find('.state--error').exists()).toBe(false)
  })

  it('shows a mentor error path to the agenda', async () => {
    vi.stubGlobal(
      'fetch',
      routeFetch({
        'GET /api/user': () => json(200, { data: mentor }),
        'GET /api/profile': () => json(500, { message: 'x' }),
        'GET /api/me/slots': () => slots(0),
      }),
    )
    ;({ wrapper } = await mountAt('/welcome'))
    await until(wrapper, '.state--error')
    expect(wrapper.find('a[href="/agenda"]').exists()).toBe(true)
  })

  it('shows a loading state first and needs a signed-in user', async () => {
    let release
    const gate = new Promise((resolve) => {
      release = resolve
    })
    vi.stubGlobal(
      'fetch',
      routeFetch({
        'GET /api/user': () => json(200, { data: mentee }),
        'GET /api/profile': async () => {
          await gate
          return profile([])
        },
      }),
    )
    ;({ wrapper } = await mountAt('/welcome'))
    expect(wrapper.find('.state--loading').exists()).toBe(true)
    release()
    await until(wrapper, '.alert--success')
    expect(wrapper.find('.state--loading').exists()).toBe(false)
    wrapper.unmount()

    vi.stubGlobal('fetch', routeFetch({ 'GET /api/user': () => json(401, { message: 'Unauthenticated.' }) }))
    let router
    ;({ wrapper, router } = await mountAt('/welcome'))
    expect(router.currentRoute.value.name).toBe('login')
  })
})
