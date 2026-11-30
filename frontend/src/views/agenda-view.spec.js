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

const mentor = { id: 4, name: 'Sofia', email: 's@example.com', role: 'mentor', timezone: 'America/Sao_Paulo' }
const page = (data) => ({ data, links: {}, meta: { current_page: 1, last_page: 1, per_page: 100, total: data.length } })

/**
 * Fake slots API with an in-memory store. "Now" is 2026-11-30 12:00Z
 * (Monday, 09:00 in Sao Paulo).
 */
function fakeBackend(initial = [], { user = mentor } = {}) {
  let slots = [...initial]
  let nextId = 100
  const calls = []
  const fetchMock = vi.fn(async (input, init = {}) => {
    const url = new URL(input, 'http://app.test')
    const method = init.method ?? 'GET'
    const body = init.body ? JSON.parse(init.body) : undefined
    calls.push({ method, path: url.pathname, query: Object.fromEntries(url.searchParams), body })
    if (url.pathname === '/api/user') return json(200, { data: user })
    if (url.pathname === '/api/me/slots' && method === 'GET') {
      const from = url.searchParams.get('from')
      const to = url.searchParams.get('to')
      const inRange = slots.filter((s) => (!from || s.starts_at >= from) && (!to || s.starts_at < to))
      return json(200, page(url.searchParams.get('per_page') === '1' ? inRange.slice(0, 1) : inRange))
    }
    if (url.pathname === '/api/me/slots' && method === 'POST') {
      const created = { id: nextId++, mentor_id: 4, ...body, duration_minutes: 60, status: 'open' }
      slots.push(created)
      return json(201, { data: created })
    }
    const m = url.pathname.match(/^\/api\/me\/slots\/(\d+)$/)
    if (m) {
      const existing = slots.find((s) => s.id === Number(m[1]))
      if (!existing) return json(404, { message: 'Not found.' })
      if (existing.status === 'booked') return json(409, { message: 'This slot is booked and cannot be changed or removed.' })
      if (method === 'PATCH') {
        Object.assign(existing, body)
        return json(200, { data: existing })
      }
      if (method === 'DELETE') {
        slots = slots.filter((s) => s !== existing)
        return new Response(null, { status: 204 })
      }
    }
    throw new Error(`unexpected ${method} ${url.pathname}`)
  })
  return { fetchMock, calls, get slots() { return slots } }
}

async function mountAgenda(backend) {
  vi.stubGlobal('fetch', backend.fetchMock)
  const pinia = createPinia()
  setActivePinia(pinia)
  const router = createAppRouter(createMemoryHistory())
  await router.push('/agenda')
  const wrapper = mount(App, { global: { plugins: [pinia, router] }, attachTo: document.body })
  await flushPromises()
  return { wrapper, router }
}

const setInputs = async (wrapper, values) => {
  for (const [id, value] of Object.entries(values)) await wrapper.get(`#${id}`).setValue(value)
}
const button = (wrapper, label) => wrapper.findAll('button').find((b) => b.text().replace(/\s+/g, ' ').trim().startsWith(label))

describe('mentor agenda', () => {
  let wrapper

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-30T12:00:00Z'))
    document.cookie = 'XSRF-TOKEN=t; path=/'
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  })

  afterEach(() => {
    wrapper?.unmount()
    wrapper = null
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('explains how to publish the first slot when the agenda is empty', async () => {
    ;({ wrapper } = await mountAgenda(fakeBackend()))
    const empty = wrapper.get('.state--empty')
    expect(empty.text()).toContain('You have not published any free time yet')
    expect(empty.text()).toContain('Mentees can only book times you publish')
    expect(button(empty, 'Add your first slot')).toBeTruthy()
    expect(wrapper.text()).toContain('America/Sao Paulo (GMT-03:00)')
  })

  it("loads the mentor's local week as a UTC window", async () => {
    const backend = fakeBackend()
    ;({ wrapper } = await mountAgenda(backend))
    const weekCall = backend.calls.find((c) => c.path === '/api/me/slots' && c.query.from)
    expect(weekCall.query).toMatchObject({ from: '2026-11-30T03:00:00Z', to: '2026-12-07T03:00:00Z' })
    expect(wrapper.findAll('.day')).toHaveLength(7)
  })

  it('adds a slot typed in local time and sends UTC', async () => {
    const backend = fakeBackend()
    ;({ wrapper } = await mountAgenda(backend))
    await button(wrapper, 'Add your first slot').trigger('click')
    await setInputs(wrapper, { date: '2026-12-01', start: '10:00', end: '11:30' })
    expect(wrapper.get('.slot-form__preview').text()).toMatch(/10:00.*11:30.*GMT-03:00.*1 h 30 min/)
    await wrapper.get('.slot-form form').trigger('submit')
    await flushPromises()
    const post = backend.calls.find((c) => c.method === 'POST')
    expect(post.body).toEqual({ starts_at: '2026-12-01T13:00:00Z', ends_at: '2026-12-01T14:30:00Z' })
    expect(wrapper.find('.slot-form').exists()).toBe(false)
    expect(wrapper.get('.alert--success').text()).toMatch(/Slot added/)
    expect(wrapper.find('.state--empty').exists()).toBe(false)
    expect(wrapper.get('.slot').text()).toMatch(/10:00.*11:30/)
  })

  it('blocks end-before-start and overlaps before calling the API', async () => {
    const backend = fakeBackend([
      { id: 1, mentor_id: 4, starts_at: '2026-12-01T13:00:00Z', ends_at: '2026-12-01T14:00:00Z', duration_minutes: 60, status: 'open' },
    ])
    ;({ wrapper } = await mountAgenda(backend))
    await button(wrapper, 'Add a slot').trigger('click')
    await setInputs(wrapper, { date: '2026-12-01', start: '12:00', end: '11:00' })
    await wrapper.get('.slot-form form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('#end').attributes('aria-invalid')).toBe('true')
    expect(wrapper.get('#end-error').text()).toMatch(/end must be after the start/)

    await setInputs(wrapper, { start: '10:30', end: '11:30' })
    await wrapper.get('.slot-form form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('#start-error').text()).toMatch(/overlaps your slot/)
    expect(backend.calls.some((c) => c.method === 'POST')).toBe(false)
  })

  it('shows API validation errors on the right field', async () => {
    const backend = fakeBackend()
    backend.fetchMock.mockImplementation(
      ((orig) => async (input, init = {}) =>
        init.method === 'POST'
          ? json(422, { message: 'Overlap', errors: { starts_at: ['This overlaps your slot 9 (2026-12-01 13:00 to 2026-12-01 14:00 UTC).'] } })
          : orig(input, init))(backend.fetchMock.getMockImplementation()),
    )
    ;({ wrapper } = await mountAgenda(backend))
    await button(wrapper, 'Add your first slot').trigger('click')
    await setInputs(wrapper, { date: '2026-12-01', start: '10:00', end: '11:00' })
    await wrapper.get('.slot-form form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('#start-error').text()).toMatch(/overlaps your slot 9/)
    expect(wrapper.find('.slot-form').exists()).toBe(true)
  })

  it('edits a slot with prefilled local values and PATCH', async () => {
    const backend = fakeBackend([
      { id: 1, mentor_id: 4, starts_at: '2026-12-01T13:00:00Z', ends_at: '2026-12-01T14:00:00Z', duration_minutes: 60, status: 'open' },
    ])
    ;({ wrapper } = await mountAgenda(backend))
    await button(wrapper, 'Change').trigger('click')
    expect(wrapper.get('#date').element.value).toBe('2026-12-01')
    expect(wrapper.get('#start').element.value).toBe('10:00')
    expect(wrapper.get('#end').element.value).toBe('11:00')
    await setInputs(wrapper, { start: '14:00', end: '15:00' })
    await wrapper.get('.slot-form form').trigger('submit')
    await flushPromises()
    const patch = backend.calls.find((c) => c.method === 'PATCH')
    expect(patch.path).toBe('/api/me/slots/1')
    expect(patch.body).toEqual({ starts_at: '2026-12-01T17:00:00Z', ends_at: '2026-12-01T18:00:00Z' })
    expect(wrapper.get('.alert--success').text()).toMatch(/Slot changed/)
  })

  it('closes the form and refreshes when a Change gets a 409', async () => {
    const backend = fakeBackend([
      { id: 1, mentor_id: 4, starts_at: '2026-12-01T13:00:00Z', ends_at: '2026-12-01T14:00:00Z', duration_minutes: 60, status: 'open' },
    ])
    ;({ wrapper } = await mountAgenda(backend))
    await button(wrapper, 'Change').trigger('click')
    backend.slots[0].status = 'booked' // a mentee books it while the form is open
    await setInputs(wrapper, { start: '14:00', end: '15:00' })
    await wrapper.get('.slot-form form').trigger('submit')
    await flushPromises()
    expect(wrapper.find('.slot-form').exists()).toBe(false)
    expect(wrapper.get('.alert--error').text()).toContain('This slot is booked')
    expect(wrapper.find('.slot--open').exists()).toBe(false)
    expect(wrapper.get('.slot--booked').text()).toContain('Booked')
  })

  it('removes a slot only after confirmation', async () => {
    const backend = fakeBackend([
      { id: 1, mentor_id: 4, starts_at: '2026-12-01T13:00:00Z', ends_at: '2026-12-01T14:00:00Z', duration_minutes: 60, status: 'open' },
    ])
    ;({ wrapper } = await mountAgenda(backend))
    await button(wrapper, 'Remove').trigger('click')
    expect(backend.calls.some((c) => c.method === 'DELETE')).toBe(false)
    expect(wrapper.text()).toContain('Remove this slot?')
    await button(wrapper, 'Keep it').trigger('click')
    expect(wrapper.find('.slot__confirm').exists()).toBe(false)

    await button(wrapper, 'Remove').trigger('click')
    await button(wrapper, 'Yes, remove').trigger('click')
    await flushPromises()
    expect(backend.calls.find((c) => c.method === 'DELETE').path).toBe('/api/me/slots/1')
    expect(wrapper.get('.alert--success').text()).toMatch(/Slot removed/)
    expect(wrapper.findAll('.slot')).toHaveLength(0)
  })

  it('shows booked and started slots distinctly, without edit or remove', async () => {
    const backend = fakeBackend([
      { id: 1, mentor_id: 4, starts_at: '2026-12-01T13:00:00Z', ends_at: '2026-12-01T14:00:00Z', duration_minutes: 60, status: 'booked' },
      { id: 2, mentor_id: 4, starts_at: '2026-11-30T11:30:00Z', ends_at: '2026-11-30T12:30:00Z', duration_minutes: 60, status: 'open' },
      { id: 3, mentor_id: 4, starts_at: '2026-12-02T13:00:00Z', ends_at: '2026-12-02T14:00:00Z', duration_minutes: 60, status: 'open' },
    ])
    ;({ wrapper } = await mountAgenda(backend))
    const booked = wrapper.get('.slot--booked')
    expect(booked.text()).toContain('Booked')
    expect(booked.text()).toContain('cannot be changed or removed')
    expect(booked.findAll('button')).toHaveLength(0)
    const started = wrapper.get('.slot--past')
    expect(started.text()).toContain('Started')
    expect(started.findAll('button')).toHaveLength(0)
    expect(wrapper.get('.slot--open').findAll('button')).toHaveLength(2)
  })

  it('explains a 409 (booked meanwhile) and refreshes the week', async () => {
    const backend = fakeBackend([
      { id: 1, mentor_id: 4, starts_at: '2026-12-01T13:00:00Z', ends_at: '2026-12-01T14:00:00Z', duration_minutes: 60, status: 'open' },
    ])
    ;({ wrapper } = await mountAgenda(backend))
    backend.slots[0].status = 'booked' // a mentee books it while the page is open
    await button(wrapper, 'Remove').trigger('click')
    await button(wrapper, 'Yes, remove').trigger('click')
    await flushPromises()
    expect(wrapper.get('.alert--error').text()).toContain('This slot is booked')
    expect(wrapper.get('.slot--booked').exists()).toBe(true)
  })

  it('navigates weeks and keeps "next day" slots under their start day', async () => {
    const backend = fakeBackend([
      // 23:00 on 8 Dec to 00:30 on 9 Dec in Sao Paulo
      { id: 5, mentor_id: 4, starts_at: '2026-12-09T02:00:00Z', ends_at: '2026-12-09T03:30:00Z', duration_minutes: 90, status: 'open' },
    ])
    ;({ wrapper } = await mountAgenda(backend))
    expect(wrapper.findAll('.slot')).toHaveLength(0)
    await button(wrapper, 'Next week').trigger('click')
    await flushPromises()
    const day = wrapper.findAll('.day').find((d) => d.find('.slot').exists())
    expect(day.get('.day__title').text()).toMatch(/8/)
    expect(day.get('.slot').text()).toContain('(next day)')
    expect(button(wrapper, 'This week')).toBeTruthy()
  })

  it('is only for mentors', async () => {
    const backend = fakeBackend([], { user: { ...mentor, role: 'mentee' } })
    let router
    ;({ wrapper, router } = await mountAgenda(backend))
    expect(router.currentRoute.value.name).toBe('home')
  })
})
