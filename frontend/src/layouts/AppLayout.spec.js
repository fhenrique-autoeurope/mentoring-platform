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
})
