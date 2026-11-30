import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App.vue'
import { createAppRouter } from '../router'

function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('AppLayout session retry', () => {
  beforeEach(() => {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('re-runs the route guard after a successful retry', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json(500, { message: 'Server Error' }))
      .mockResolvedValue(json(200, { data: { id: 1, name: 'Ana', role: 'mentor', timezone: 'UTC' } }))
    vi.stubGlobal('fetch', fetchMock)

    const pinia = createPinia()
    setActivePinia(pinia)
    const router = createAppRouter(createMemoryHistory())
    // Session check fails: treated as a guest, so /profile goes to login.
    await router.push('/profile')
    expect(router.currentRoute.value.name).toBe('login')

    const wrapper = mount(App, { global: { plugins: [pinia, router] } })
    await flushPromises()
    const retry = wrapper.findAll('button').find((b) => b.text() === 'Retry')
    expect(retry).toBeTruthy()
    await retry.trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe('/profile'))
    expect(wrapper.text()).not.toContain('We could not check')
    wrapper.unmount()
  })

  async function mountSignedIn(fetchMock) {
    vi.stubGlobal('fetch', fetchMock)
    const pinia = createPinia()
    setActivePinia(pinia)
    const router = createAppRouter(createMemoryHistory())
    await router.push('/')
    const wrapper = mount(App, { attachTo: document.body, global: { plugins: [pinia, router] } })
    await flushPromises()
    return { wrapper, router }
  }

  const ana = { data: { id: 1, name: 'Ana', role: 'mentor', timezone: 'UTC' } }

  it('logs out and goes home', async () => {
    const fetchMock = vi.fn(async (url, opts) =>
      opts?.method === 'POST' ? new Response(null, { status: 204 }) : json(200, ana),
    )
    const { wrapper, router } = await mountSignedIn(fetchMock)
    await router.push('/profile')
    await flushPromises()
    await wrapper.findAll('button').find((b) => b.text() === 'Log out').trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('home'))
    expect(wrapper.text()).toContain('Log in')
    wrapper.unmount()
  })

  it('shows an error when logout fails', async () => {
    const fetchMock = vi.fn(async (url, opts) =>
      opts?.method === 'POST' ? json(500, { message: 'Logout broke' }) : json(200, ana),
    )
    const { wrapper } = await mountSignedIn(fetchMock)
    await wrapper.findAll('button').find((b) => b.text() === 'Log out').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))
    expect(wrapper.get('[role="alert"]').text()).toContain('Something went wrong')
    wrapper.unmount()
  })

  it('moves focus to the main region after navigating', async () => {
    const { wrapper, router } = await mountSignedIn(vi.fn(async () => json(200, ana)))
    await router.push('/profile')
    await flushPromises()
    await router.push('/agenda')
    await flushPromises()
    expect(document.activeElement).toBe(wrapper.get('main').element)
    wrapper.unmount()
  })
})
