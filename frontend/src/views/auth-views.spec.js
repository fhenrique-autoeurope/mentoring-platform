import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App.vue'
import { createAppRouter } from '../router'
import { useAuthStore } from '../stores/auth'

function json(status, body) {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const user = (role) => ({ id: 7, name: 'Ana', email: 'ana@example.com', role, timezone: 'Europe/Lisbon' })

async function mountAt(path) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const router = createAppRouter(createMemoryHistory())
  await router.push(path)
  const wrapper = mount(App, { global: { plugins: [pinia, router] }, attachTo: document.body })
  await flushPromises()
  return { wrapper, router, auth: useAuthStore() }
}

describe('login and register screens', () => {
  let fetchMock
  let wrapper

  beforeEach(() => {
    document.cookie = 'XSRF-TOKEN=t; path=/'
    fetchMock = vi.fn(async (url) => {
      if (url === '/api/user') return json(401, { message: 'Unauthenticated.' })
      throw new Error(`unexpected ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  })

  afterEach(() => {
    wrapper?.unmount()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('login shows accessible client errors without calling the API', async () => {
    ;({ wrapper } = await mountAt('/login'))
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    const summary = wrapper.get('.error-summary')
    expect(summary.attributes('role')).toBe('alert')
    expect(summary.text()).toContain('Enter your email address.')
    const email = wrapper.get('#email')
    expect(email.attributes('aria-invalid')).toBe('true')
    expect(email.attributes('aria-describedby')).toBe('email-error')
    expect(fetchMock.mock.calls.filter(([u]) => u === '/api/login')).toHaveLength(0)
  })

  it('login shows wrong credentials as one message and clears the password', async () => {
    ;({ wrapper } = await mountAt('/login'))
    fetchMock.mockImplementation(async () =>
      json(422, { message: 'These credentials do not match our records.', errors: { email: ['These credentials do not match our records.'] } }),
    )
    await wrapper.get('#email').setValue('ana@example.com')
    await wrapper.get('#password').setValue('wrongpass')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('.error-summary').text()).toContain('These credentials do not match our records.')
    expect(wrapper.get('#password').element.value).toBe('')
  })

  it('login goes to the safe redirect after success', async () => {
    let router
    ;({ wrapper, router } = await mountAt('/login?redirect=/welcome'))
    fetchMock.mockImplementation(async () => json(200, { data: user('mentee') }))
    await wrapper.get('#email').setValue('ana@example.com')
    await wrapper.get('#password').setValue('password1')
    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('welcome'))
    await flushPromises()
    expect(wrapper.text()).toContain('Find a mentor')
  })

  it('forwards only a safe redirect to the sign-up link', async () => {
    const signUpHref = async () => {
      await vi.waitFor(() => expect(wrapper.find('main').find('a[href^="/register"]').exists()).toBe(true))
      return wrapper.get('main').get('a[href^="/register"]').attributes('href')
    }
    ;({ wrapper } = await mountAt('/login?redirect=/profile'))
    expect(await signUpHref()).toBe('/register?redirect=/profile')
    wrapper.unmount()
    for (const bad of ['https://evil.example', '//evil.example', '/\t/evil.example', '/\\evil.example']) {
      ;({ wrapper } = await mountAt(`/login?redirect=${encodeURIComponent(bad)}`))
      expect(await signUpHref(), JSON.stringify(bad)).toBe('/register')
      wrapper.unmount()
    }
    wrapper = null
  })

  it('register exposes role errors on a radiogroup and lists each zone once', async () => {
    ;({ wrapper } = await mountAt('/register'))
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    const group = wrapper.get('#role')
    expect(group.element.tagName).not.toBe('FIELDSET')
    expect(group.attributes('role')).toBe('radiogroup')
    expect(group.attributes('aria-invalid')).toBe('true')
    expect(group.attributes('aria-describedby')).toBe('role-error')
    expect(wrapper.get(`#${group.attributes('aria-labelledby')}`).text()).toBe('I want to join as')

    const values = wrapper.findAll('#timezone option').map((o) => o.element.value).filter(Boolean)
    expect(new Set(values).size).toBe(values.length)
    expect(values).toContain(Intl.DateTimeFormat().resolvedOptions().timeZone)
  })

  it('register limits the name field to 100 characters', async () => {
    ;({ wrapper } = await mountAt('/register'))
    expect(wrapper.get('#name').attributes('maxlength')).toBe('100')
  })

  it('login ignores an external redirect', async () => {
    let router
    ;({ wrapper, router } = await mountAt('/login?redirect=https://evil.example'))
    fetchMock.mockImplementation(async () => json(200, { data: user('mentee') }))
    await wrapper.get('#email').setValue('ana@example.com')
    await wrapper.get('#password').setValue('password1')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('home')
  })

  it('register confirms the role before creating the account', async () => {
    let router
    ;({ wrapper, router } = await mountAt('/register'))
    await wrapper.get('input[value="mentor"]').setValue(true)
    await wrapper.get('#name').setValue('Ana')
    await wrapper.get('#email').setValue('ana@example.com')
    await wrapper.get('#password').setValue('password1')
    await wrapper.get('#password_confirmation').setValue('password1')
    await wrapper.get('#timezone').setValue('Asia/Tokyo')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    // Nothing sent yet: the user must confirm the role first.
    expect(fetchMock.mock.calls.filter(([u]) => u === '/api/register')).toHaveLength(0)
    expect(wrapper.text()).toContain('Confirm your mentor account')
    expect(wrapper.text()).toContain('cannot be changed')
    expect(wrapper.text()).toContain('Asia/Tokyo')

    fetchMock.mockImplementation(async (url) => {
      // After sign-up the welcome checklist reads the new profile and agenda.
      if (url === '/api/profile') return json(200, { data: { missing_fields: ['bio', 'hourly_price_cents'] } })
      if (String(url).startsWith('/api/me/slots')) return json(200, { data: [], meta: { total: 0 } })
      return json(201, { data: user('mentor') })
    })
    const confirm = wrapper.findAll('button').find((b) => b.text() === 'Create mentor account')
    await confirm.trigger('click')
    await flushPromises()

    const [, init] = fetchMock.mock.calls.find(([u]) => u === '/api/register')
    expect(JSON.parse(init.body)).toEqual({
      name: 'Ana',
      email: 'ana@example.com',
      password: 'password1',
      password_confirmation: 'password1',
      role: 'mentor',
      timezone: 'Asia/Tokyo',
    })
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('welcome'))
    await flushPromises()
    await vi.waitFor(() => expect(wrapper.text()).toContain('First availability'))
    expect(wrapper.text()).toContain('0 of 3 steps done')
  })

  it('register sends a legacy browser zone (Asia/Calcutta) unchanged', async () => {
    ;({ wrapper } = await mountAt('/register'))
    await wrapper.get('input[value="mentee"]').setValue(true)
    await wrapper.get('#name').setValue('Ravi')
    await wrapper.get('#email').setValue('ravi@example.com')
    await wrapper.get('#password').setValue('password1')
    await wrapper.get('#password_confirmation').setValue('password1')
    await wrapper.get('#timezone').setValue('Asia/Calcutta')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    fetchMock.mockImplementation(async () => json(201, { data: { ...user('mentee'), timezone: 'Asia/Calcutta' } }))
    await wrapper.findAll('button').find((b) => b.text() === 'Create mentee account').trigger('click')
    await flushPromises()
    const [, init] = fetchMock.mock.calls.find(([u]) => u === '/api/register')
    expect(JSON.parse(init.body).timezone).toBe('Asia/Calcutta')
  })

  it('register returns to the form with server field errors', async () => {
    ;({ wrapper } = await mountAt('/register'))
    await wrapper.get('input[value="mentee"]').setValue(true)
    await wrapper.get('#name').setValue('Ana')
    await wrapper.get('#email').setValue('taken@example.com')
    await wrapper.get('#password').setValue('password1')
    await wrapper.get('#password_confirmation').setValue('password1')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    fetchMock.mockImplementation(async () =>
      json(422, { message: 'The email has already been taken.', errors: { email: ['The email has already been taken.'] } }),
    )
    await wrapper.findAll('button').find((b) => b.text() === 'Create mentee account').trigger('click')
    await flushPromises()
    expect(wrapper.find('form').exists()).toBe(true)
    expect(wrapper.get('#email').attributes('aria-invalid')).toBe('true')
    expect(wrapper.get('#email-error').text()).toBe('The email has already been taken.')
    // Entered values are kept.
    expect(wrapper.get('#name').element.value).toBe('Ana')
  })

  it('shows no external login options', async () => {
    ;({ wrapper } = await mountAt('/login'))
    expect(wrapper.text()).not.toMatch(/google|github|facebook|apple|linkedin/i)
    await wrapper.unmount()
    ;({ wrapper } = await mountAt('/register'))
    expect(wrapper.text()).not.toMatch(/google|github|facebook|apple|linkedin/i)
  })
})
