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

const mentorUser = { id: 4, name: 'Ana Mentor', email: 'ana@example.com', role: 'mentor', timezone: 'Europe/Lisbon' }
const menteeUser = { id: 9, name: 'Bea', email: 'bea@example.com', role: 'mentee', timezone: 'Asia/Tokyo' }

const emptyMentorProfile = {
  user_id: 4,
  name: 'Ana Mentor',
  role: 'mentor',
  bio: null,
  skills: [],
  experience_level: null,
  links: [],
  avatar_url: null,
  hourly_price_cents: null,
  currency: 'EUR',
  timezone: 'Europe/Lisbon',
  updated_at: '2026-11-30T09:54:32Z',
  missing_fields: ['bio', 'skills', 'experience_level', 'links', 'avatar_url', 'hourly_price_cents'],
}

/** fetch mock routed by "METHOD path" -> handler(init) */
function routeFetch(routes) {
  return vi.fn(async (url, init = {}) => {
    const key = `${init.method ?? 'GET'} ${url}`
    const handler = routes[key]
    if (!handler) throw new Error(`unexpected ${key}`)
    return handler(init)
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

describe('profile edit', () => {
  let wrapper

  beforeEach(() => {
    document.cookie = 'XSRF-TOKEN=t; path=/'
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  })

  afterEach(() => {
    wrapper?.unmount()
    wrapper = null
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('lists what is missing and saves every field with PUT (full replacement)', async () => {
    let saved
    const fetchMock = routeFetch({
      'GET /api/user': () => json(200, { data: mentorUser }),
      'GET /api/profile': () => json(200, { data: emptyMentorProfile }),
      'PUT /api/profile': (init) => {
        saved = JSON.parse(init.body)
        return json(200, { data: { ...emptyMentorProfile, ...saved, missing_fields: [] } })
      },
    })
    vi.stubGlobal('fetch', fetchMock)
    ;({ wrapper } = await mountAt('/profile'))
    await until(wrapper, '#bio')

    const notice = wrapper.get('.completeness')
    expect(notice.text()).toContain('Your profile is incomplete')
    expect(notice.text()).toContain('Others can already see it')
    expect(notice.text()).toContain('Hourly price')

    await wrapper.get('#bio').setValue('  I help with Vue.  ')
    await wrapper.get('#experience_level').setValue('senior')
    await wrapper.get('#skills').setValue('Vue')
    await wrapper.get('#skills').trigger('keydown', { key: 'Enter' })
    await wrapper.get('#avatar_url').setValue('https://img.example/a.png')
    await wrapper.get('#hourly_price').setValue('45,50')
    expect(wrapper.text()).toContain('You have unsaved changes.')

    await wrapper.get('form.profile-form').trigger('submit')
    await flushPromises()

    expect(saved).toEqual({
      bio: 'I help with Vue.',
      skills: ['vue'],
      experience_level: 'senior',
      links: [],
      avatar_url: 'https://img.example/a.png',
      hourly_price_cents: 4550,
    })
    // Name and time zone did not change: no PATCH /api/user.
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(false)
    expect(wrapper.text()).toContain('Your profile is complete.')
    expect(wrapper.text()).toContain('Your profile is saved.')
    expect(wrapper.text()).not.toContain('You have unsaved changes.')
  })

  it('updates name and time zone on the account with PATCH /api/user', async () => {
    let patched
    vi.stubGlobal(
      'fetch',
      routeFetch({
        'GET /api/user': () => json(200, { data: mentorUser }),
        'GET /api/profile': () => json(200, { data: emptyMentorProfile }),
        'PATCH /api/user': (init) => {
          patched = JSON.parse(init.body)
          return json(200, { data: { ...mentorUser, ...patched } })
        },
        'PUT /api/profile': () => json(200, { data: { ...emptyMentorProfile, name: 'Ana M.', timezone: 'Asia/Tokyo' } }),
      }),
    )
    ;({ wrapper } = await mountAt('/profile'))
    await until(wrapper, '#name')
    await wrapper.get('#name').setValue('Ana M.')
    await wrapper.get('#timezone').setValue('Asia/Tokyo')
    await wrapper.get('form.profile-form').trigger('submit')
    await flushPromises()
    expect(patched).toEqual({ name: 'Ana M.', timezone: 'Asia/Tokyo' })
    // The footer now shows the new zone.
    expect(wrapper.get('.site-footer').text()).toContain('Asia/Tokyo')
  })

  it('shows client errors before calling the API and maps API errors to fields', async () => {
    const fetchMock = routeFetch({
      'GET /api/user': () => json(200, { data: mentorUser }),
      'GET /api/profile': () => json(200, { data: emptyMentorProfile }),
      'PUT /api/profile': () =>
        json(422, {
          message: 'The links.0.url field must be a valid URL.',
          errors: { 'links.0.url': ['The links.0.url field must be a valid URL.'] },
        }),
    })
    vi.stubGlobal('fetch', fetchMock)
    ;({ wrapper } = await mountAt('/profile'))
    await until(wrapper, '#avatar_url')

    await wrapper.get('#avatar_url').setValue('http://insecure.example/a.png')
    await wrapper.get('#hourly_price').setValue('lots')
    await wrapper.get('form.profile-form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('.error-summary').text()).toContain('https://')
    expect(wrapper.get('#hourly_price').attributes('aria-invalid')).toBe('true')
    expect(fetchMock.mock.calls.some(([u, i]) => u === '/api/profile' && i?.method === 'PUT')).toBe(false)

    await wrapper.get('#avatar_url').setValue('')
    await wrapper.get('#hourly_price').setValue('')
    await wrapper.findAll('button').find((b) => b.text() === 'Add a link').trigger('click')
    await wrapper.get('#links-0-label').setValue('Site')
    await wrapper.get('#links-0-url').setValue('https://ok.example')
    await wrapper.get('form.profile-form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('#links-0-url').attributes('aria-invalid')).toBe('true')
    expect(wrapper.get('#links-0-url-error').text()).toBe('The link 1 URL field must be a valid URL.')
  })

  it('does not show a price field to mentees and never sends a price', async () => {
    let saved
    const menteeProfile = {
      ...emptyMentorProfile,
      user_id: 9,
      name: 'Bea',
      role: 'mentee',
      timezone: 'Asia/Tokyo',
      hourly_price_cents: null,
      currency: null,
      missing_fields: ['bio'],
    }
    vi.stubGlobal(
      'fetch',
      routeFetch({
        'GET /api/user': () => json(200, { data: menteeUser }),
        'GET /api/profile': () => json(200, { data: menteeProfile }),
        'PUT /api/profile': (init) => {
          saved = JSON.parse(init.body)
          return json(200, { data: { ...menteeProfile, ...saved } })
        },
      }),
    )
    ;({ wrapper } = await mountAt('/profile'))
    await until(wrapper, '#bio')
    expect(wrapper.find('#hourly_price').exists()).toBe(false)
    await wrapper.get('#bio').setValue('Learning Vue')
    await wrapper.get('form.profile-form').trigger('submit')
    await flushPromises()
    expect(saved).not.toHaveProperty('hourly_price_cents')
  })

  it('shows a retryable error when the profile cannot load', async () => {
    let calls = 0
    vi.stubGlobal(
      'fetch',
      routeFetch({
        'GET /api/user': () => json(200, { data: mentorUser }),
        'GET /api/profile': () => (++calls === 1 ? json(500, { message: 'boom' }) : json(200, { data: emptyMentorProfile })),
      }),
    )
    ;({ wrapper } = await mountAt('/profile'))
    const alert = await until(wrapper, '.state--error')
    expect(alert.text()).toContain('We could not load your profile')
    expect(alert.text()).not.toContain('boom')
    await alert.get('button').trigger('click')
    await until(wrapper, '#bio')
  })
})

describe('public profile', () => {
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

  const mentorPublic = {
    ...emptyMentorProfile,
    missing_fields: undefined,
    bio: 'Line one\nLine two <script>alert(1)</script>',
    skills: ['vue', 'testing'],
    experience_level: 'lead',
    links: [
      { label: 'GitHub', url: 'https://github.com/ana' },
      { label: 'Bad', url: 'javascript:alert(1)' },
    ],
    hourly_price_cents: 4500,
    upcoming_slots: [
      { id: 1, mentor_id: 4, starts_at: '2026-12-01T23:30:00Z', ends_at: '2026-12-02T00:30:00Z', duration_minutes: 60, status: 'open' },
    ],
  }

  it("shows a mentor's price, skills, safe links and slots in the viewer's time zone", async () => {
    vi.stubGlobal(
      'fetch',
      routeFetch({
        'GET /api/user': () => json(200, { data: menteeUser }), // viewer in Asia/Tokyo
        'GET /api/users/4/profile': () => json(200, { data: mentorPublic }),
        'GET /api/mentors/4/slots?per_page=50': () => json(200, { data: mentorPublic.upcoming_slots, meta: { current_page: 1, last_page: 1 } }),
      }),
    )
    ;({ wrapper } = await mountAt('/users/4'))
    await until(wrapper, '.slot-list time')
    const text = wrapper.text()
    expect(text).toContain('Ana Mentor')
    expect(text).toMatch(/€45\.00|45,00\s?€/)
    expect(text).toContain('no payment is taken')
    expect(text).toContain('Lead / Principal')
    expect(wrapper.findAll('.chip').map((c) => c.text())).toEqual(['vue', 'testing'])
    // Bio is text, never HTML.
    expect(wrapper.find('.bio script').exists()).toBe(false)
    expect(wrapper.get('.bio').text()).toContain('<script>')
    // Only http(s) links are rendered, opened safely.
    const links = wrapper.findAll('.link-list a')
    expect(links).toHaveLength(1)
    expect(links[0].attributes('rel')).toBe('noopener noreferrer nofollow')
    // 23:30 UTC on 1 Dec is 08:30 on 2 Dec in Tokyo.
    const time = wrapper.get('.slot-list time')
    expect(time.attributes('datetime')).toBe('2026-12-01T23:30:00Z')
    expect(time.text()).toMatch(/2 Dec|Dec 2/)
    expect(time.text()).toMatch(/08:30.*09:30/)
    expect(time.text()).toContain('GMT+09:00')
    expect(wrapper.find('.owner-note').exists()).toBe(false)
  })

  it('shows an empty slots state with a next step', async () => {
    vi.stubGlobal(
      'fetch',
      routeFetch({
        'GET /api/user': () => json(401, { message: 'Unauthenticated.' }),
        'GET /api/users/4/profile': () => json(200, { data: { ...mentorPublic, upcoming_slots: [] } }),
        'GET /api/mentors/4/slots?per_page=50': () => json(200, { data: [], meta: { current_page: 1, last_page: 1 } }),
      }),
    )
    ;({ wrapper } = await mountAt('/users/4'))
    const empty = await until(wrapper, '.state--empty')
    expect(empty.text()).toContain('No open slots right now')
    expect(empty.find('a').text()).toBe('Find other mentors')
  })

  it('tells the owner what is incomplete', async () => {
    vi.stubGlobal(
      'fetch',
      routeFetch({
        'GET /api/user': () => json(200, { data: mentorUser }),
        'GET /api/users/4/profile': () => json(200, { data: { ...emptyMentorProfile, missing_fields: undefined } }),
        'GET /api/mentors/4/slots?per_page=50': () => json(200, { data: [], meta: { current_page: 1, last_page: 1 } }),
      }),
    )
    ;({ wrapper } = await mountAt('/users/4'))
    const note = await until(wrapper, '.owner-note')
    expect(note.text()).toContain('This is how others see your profile.')
    expect(note.text()).toContain('Still missing: Bio, Skills, Experience level, Links, Avatar, Hourly price.')
    expect(wrapper.text()).toContain('Hourly price not set yet.')
    expect(wrapper.text()).toContain('You have no open slots')
  })

  it('does not show a price on mentee profiles', async () => {
    vi.stubGlobal(
      'fetch',
      routeFetch({
        'GET /api/user': () => json(200, { data: mentorUser }),
        'GET /api/users/9/profile': () =>
          json(200, { data: { ...emptyMentorProfile, user_id: 9, name: 'Bea', role: 'mentee', bio: 'Learning' } }),
      }),
    )
    ;({ wrapper } = await mountAt('/users/9'))
    await until(wrapper, '.bio')
    expect(wrapper.text()).not.toMatch(/per hour|Open slots|price/i)
  })

  it('shows "not found" (with log in for guests) on 404', async () => {
    vi.stubGlobal(
      'fetch',
      routeFetch({
        'GET /api/user': () => json(401, { message: 'Unauthenticated.' }),
        'GET /api/users/9/profile': () => json(404, { message: 'Profile not found.' }),
      }),
    )
    ;({ wrapper } = await mountAt('/users/9'))
    const empty = await until(wrapper, '.state--empty')
    expect(wrapper.get('h1').text()).toBe('Profile not found')
    expect(empty.text()).toContain('only visible after you log in')
    expect(empty.findAll('a').map((a) => a.attributes('href'))).toContain('/login?redirect=/users/9')
  })
})
