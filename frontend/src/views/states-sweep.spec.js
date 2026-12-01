import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App.vue'
import { createAppRouter } from '../router'
import { isChunkLoadError, navigationActions, navigationError } from '../router/navigationError'

// Card 17 sweep: every core screen has a distinct loading, empty and
// failed-load state, each with a next action. The per-screen specs cover the
// happy paths; this file covers the gaps found in the sweep.

function json(status, body) {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const mentee = { id: 9, name: 'Bea', email: 'b@example.com', role: 'mentee', timezone: 'UTC' }
const mentor = { id: 4, name: 'Ana', email: 'a@example.com', role: 'mentor', timezone: 'UTC' }
const meta = (total = 0) => ({ current_page: 1, last_page: 1, per_page: 100, total })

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

/** A promise you resolve by hand, to hold a request open. */
function gate() {
  let open
  const promise = new Promise((resolve) => {
    open = resolve
  })
  return { promise, open }
}

let wrapper
beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  navigationError.value = null
})
afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('a page that cannot be opened', () => {
  it('tells the user and lets them try again, instead of staying silent on the old page', async () => {
    vi.stubGlobal('fetch', routeFetch({ 'GET /api/user': () => json(200, { data: mentee }) }))
    let router
    let healthy = false
    ;({ wrapper, router } = await mountAt('/'))
    router.addRoute({
      path: '/flaky',
      name: 'flaky',
      component: () =>
        healthy
          ? Promise.resolve({ template: '<h1>Flaky page</h1>' })
          : Promise.reject(new Error('Failed to fetch dynamically imported module')),
    })

    await router.push('/flaky').catch(() => {})
    await flushPromises()
    const alert = wrapper.get('.alert--error[role="alert"]')
    expect(alert.text()).toContain('We could not open that page')
    expect(router.currentRoute.value.path).toBe('/') // still on the old page

    healthy = true
    await alert.get('button').trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/flaky'))
    await flushPromises()
    expect(wrapper.find('.alert--error[role="alert"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Flaky page')
  })

  it('clears the message on the next successful navigation, and handles a missing target', async () => {
    vi.stubGlobal('fetch', routeFetch({ 'GET /api/user': () => json(401, { message: 'x' }) }))
    let router
    ;({ wrapper, router } = await mountAt('/'))
    navigationError.value = { message: 'We could not open that page.', to: null }
    await flushPromises()
    await wrapper.get('.alert--error button').trigger('click') // no target: just dismiss
    expect(navigationError.value).toBeNull()

    navigationError.value = { message: 'We could not open that page.', to: '/login' }
    await router.push('/login')
    await flushPromises()
    expect(navigationError.value).toBeNull()
  })
})

describe('a page that fails to open again', () => {
  const chunkError = () => new Error('Failed to fetch dynamically imported module: /assets/Page-abc.js')

  async function mountWithBrokenRoute(makeComponent) {
    vi.stubGlobal('fetch', routeFetch({ 'GET /api/user': () => json(200, { data: mentee }) }))
    let router
    ;({ wrapper, router } = await mountAt('/'))
    router.addRoute({ path: '/stale', name: 'stale', component: makeComponent })
    return router
  }

  it('does a full page load when the retry fails again (stale file names after a deploy)', async () => {
    const hardNavigate = vi.spyOn(navigationActions, 'hardNavigate').mockImplementation(() => {})
    const router = await mountWithBrokenRoute(() => Promise.reject(chunkError()))
    await router.push('/stale').catch(() => {})
    await flushPromises()
    expect(hardNavigate).not.toHaveBeenCalled() // first failure: only the banner
    expect(wrapper.get('.alert--error').text()).toContain('Check your connection')

    await wrapper.get('.alert--error button').trigger('click') // the retry fails again
    await vi.waitFor(() => expect(hardNavigate).toHaveBeenCalledTimes(1))
    expect(hardNavigate).toHaveBeenCalledWith('/stale')
  })

  it('does not reload when the retry works', async () => {
    const hardNavigate = vi.spyOn(navigationActions, 'hardNavigate').mockImplementation(() => {})
    let healthy = false
    const router = await mountWithBrokenRoute(() =>
      healthy ? Promise.resolve({ template: '<h1>Back</h1>' }) : Promise.reject(chunkError()),
    )
    await router.push('/stale').catch(() => {})
    await flushPromises()
    healthy = true
    await wrapper.get('.alert--error button').trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/stale'))
    expect(hardNavigate).not.toHaveBeenCalled()
  })

  it('only mentions the connection for download failures; other errors get neutral wording', async () => {
    const router = await mountWithBrokenRoute(() => Promise.reject(new TypeError("Cannot read properties of undefined (reading 'x')")))
    await router.push('/stale').catch(() => {})
    await flushPromises()
    const text = wrapper.get('.alert--error').text()
    expect(text).toContain('We could not open that page. Please try again.')
    expect(text).not.toMatch(/connection/i)
    expect(navigationError.value.chunk).toBe(false)
  })

  it('recognises the download errors of the common browsers', () => {
    for (const message of [
      'Failed to fetch dynamically imported module: https://x/a.js',
      'error loading dynamically imported module',
      'Importing a module script failed.',
      'Loading chunk 12 failed.',
      'Unable to preload CSS for /assets/a.css',
    ]) {
      expect(isChunkLoadError(new Error(message))).toBe(true)
    }
    expect(isChunkLoadError(Object.assign(new Error('x'), { name: 'ChunkLoadError' }))).toBe(true)
    expect(isChunkLoadError(new Error('Navigation cancelled'))).toBe(false)
    expect(isChunkLoadError(null)).toBe(false)
  })

  it('the default hard navigation assigns the location', () => {
    const assign = vi.fn()
    const original = window.location
    Object.defineProperty(window, 'location', { configurable: true, value: { ...original, assign } })
    try {
      navigationActions.hardNavigate('/x')
      expect(assign).toHaveBeenCalledWith('/x')
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: original })
    }
  })
})

describe('agenda: another week is loading', () => {
  const slot = {
    id: 1,
    mentor_id: 4,
    starts_at: '2026-12-02T10:00:00Z',
    ends_at: '2026-12-02T11:00:00Z',
    duration_minutes: 60,
    status: 'open',
  }

  it('shows a loading state, not an empty-looking week, while the next week loads', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-01T12:00:00Z'))
    const next = gate()
    const fetchMock = vi.fn(async (url) => {
      const u = new URL(String(url), 'http://x')
      if (u.pathname === '/api/user') return json(200, { data: mentor })
      if (u.pathname === '/api/me/slots') {
        if (u.searchParams.get('from') === '2026-12-07T00:00:00Z') {
          await next.promise
          return json(200, { data: [], meta: meta() })
        }
        return json(200, { data: [slot], meta: meta(1) })
      }
      throw new Error(`unexpected ${u.pathname}`)
    })
    vi.stubGlobal('fetch', fetchMock)
    ;({ wrapper } = await mountAt('/agenda'))
    await until(wrapper, '.week')
    expect(wrapper.text()).toContain('10:00')

    const nextWeek = wrapper.findAll('button').find((b) => b.text().includes('Next week'))
    await nextWeek.trigger('click')
    await flushPromises()
    const loading = wrapper.get('.state--loading')
    expect(loading.text()).toContain('Loading your agenda')
    expect(wrapper.find('.week').exists()).toBe(false) // no misleading empty days

    next.open()
    await vi.waitFor(() => expect(wrapper.find('.week').exists()).toBe(true))
    expect(wrapper.find('.state--loading').exists()).toBe(false)
    vi.useRealTimers()
  })
})

describe('search: results are updating', () => {
  const result = (name) => ({
    data: [
      {
        user_id: 4,
        name,
        bio_excerpt: '',
        skills: [],
        experience_level: null,
        avatar_url: null,
        hourly_price_cents: 4500,
        currency: 'EUR',
        timezone: 'UTC',
        next_slot_at: '2026-12-08T13:00:00Z',
        matching_slots_count: 1,
        slots: [],
      },
    ],
    links: {},
    meta: { current_page: 1, last_page: 1, total: 1 },
    filters: {},
    available_mentors_total: 1,
  })

  it('shows a loading label (and marks the list busy) while a new search runs', async () => {
    const second = gate()
    let calls = 0
    vi.stubGlobal(
      'fetch',
      routeFetch({
        'GET /api/user': () => json(401, { message: 'x' }),
        'GET /api/mentors': async () => {
          if (++calls === 1) return json(200, result('First result'))
          await second.promise
          return json(200, result('Second result'))
        },
      }),
    )
    let router
    ;({ wrapper, router } = await mountAt('/mentors'))
    await until(wrapper, '.mentor-list')
    expect(wrapper.text()).toContain('1 mentor found')

    await router.push('/mentors?skill=vue')
    await vi.waitFor(() => expect(wrapper.get('.mentor-list').attributes('aria-busy')).toBe('true'))
    // A visible loading label (spinner and text), and the cards keep full-contrast text.
    expect(wrapper.get('.state--loading').text()).toContain('Updating results…')
    expect(wrapper.get('.mentor-list').classes()).not.toContain('mentor-list--busy')
    expect(wrapper.get('.mentor-list').attributes('style') ?? '').not.toMatch(/opacity/)
    expect(wrapper.text()).not.toContain('1 mentor found')

    second.open()
    await vi.waitFor(() => expect(wrapper.text()).toContain('Second result'))
    expect(wrapper.get('.mentor-list').attributes('aria-busy')).toBe('false')
    expect(wrapper.find('.state--loading').exists()).toBe(false)
    expect(wrapper.text()).toContain('1 mentor found')
  })
})

describe('public profile: moving to another profile', () => {
  const profile = (id, name) => ({
    user_id: id,
    name,
    role: 'mentor',
    bio: 'Bio of ' + name,
    skills: [],
    links: [],
    avatar_url: null,
    experience_level: null,
    hourly_price_cents: 4500,
    currency: 'EUR',
    timezone: 'UTC',
  })

  it('does not keep showing the previous profile while the next one loads', async () => {
    const second = gate()
    vi.stubGlobal(
      'fetch',
      routeFetch({
        'GET /api/user': () => json(401, { message: 'x' }),
        'GET /api/users/4/profile': () => json(200, { data: profile(4, 'Ana First') }),
        'GET /api/users/5/profile': async () => {
          await second.promise
          return json(200, { data: profile(5, 'Cy Second') })
        },
        'GET /api/mentors/4/slots': () => json(200, { data: [], meta: meta() }),
        'GET /api/mentors/5/slots': () => json(200, { data: [], meta: meta() }),
      }),
    )
    let router
    ;({ wrapper, router } = await mountAt('/users/4'))
    await until(wrapper, 'h1')
    expect(wrapper.text()).toContain('Ana First')

    await router.push('/users/5')
    await vi.waitFor(() => expect(wrapper.find('.state--loading').exists()).toBe(true))
    expect(wrapper.text()).not.toContain('Ana First')

    second.open()
    await vi.waitFor(() => expect(wrapper.text()).toContain('Cy Second'))
  })
})
