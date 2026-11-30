import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import LocalDateTime from './LocalDateTime.vue'
import ErrorState from './ErrorState.vue'
import EmptyState from './EmptyState.vue'
import LoadingState from './LoadingState.vue'
import { useAsync } from '../composables/useAsync'
import { useAuthStore } from '../stores/auth'

describe('LocalDateTime', () => {
  let pinia

  beforeEach(() => {
    pinia = createPinia()
    setActivePinia(pinia)
  })

  function mountWithZone(timezone, props) {
    const auth = useAuthStore()
    auth.user = { id: 1, name: 'A', role: 'mentee', timezone }
    return mount(LocalDateTime, { props, global: { plugins: [pinia] } })
  }

  it("renders the instant in the user's zone and keeps UTC in the datetime attribute", () => {
    const wrapper = mountWithZone('Asia/Tokyo', { value: '2026-12-01T23:30:00Z' })
    const time = wrapper.get('time')
    expect(time.attributes('datetime')).toBe('2026-12-01T23:30:00Z')
    expect(time.attributes('title')).toContain('Asia/Tokyo')
    expect(time.text()).toContain('2026')
    expect(time.text()).toContain('08:30')
    expect(time.text()).toContain('GMT+09:00')
  })

  it('updates when the user zone changes', async () => {
    const wrapper = mountWithZone('UTC', { value: '2026-12-01T09:00:00Z', format: 'time' })
    expect(wrapper.text()).toContain('09:00')
    useAuthStore().user = { ...useAuthStore().user, timezone: 'America/Sao_Paulo' }
    await nextTick()
    expect(wrapper.text()).toContain('06:00')
  })

  it('renders ranges', () => {
    const wrapper = mountWithZone('UTC', { value: '2026-12-01T09:00:00Z', end: '2026-12-01T10:00:00Z' })
    expect(wrapper.text()).toMatch(/09:00.*10:00/)
  })

  it('shows a fallback for missing values', () => {
    const wrapper = mountWithZone('UTC', { value: null })
    expect(wrapper.find('time').exists()).toBe(false)
    expect(wrapper.text()).toBe('—')
  })
})

describe('state components', () => {
  it('LoadingState is a polite live region', () => {
    const wrapper = mount(LoadingState, { props: { label: 'Loading profile…' } })
    expect(wrapper.attributes('role')).toBe('status')
    expect(wrapper.text()).toBe('Loading profile…')
  })

  it('ErrorState shows the message and a retry button only with a listener', async () => {
    const onRetry = vi.fn()
    const withRetry = mount(ErrorState, { props: { error: new Error('Server down'), onRetry } })
    expect(withRetry.attributes('role')).toBe('alert')
    expect(withRetry.text()).toContain('Server down')
    await withRetry.get('button').trigger('click')
    expect(onRetry).toHaveBeenCalledTimes(1)

    const withoutRetry = mount(ErrorState, { props: { error: 'Nope' } })
    expect(withoutRetry.find('button').exists()).toBe(false)
  })

  it('EmptyState renders a next action', () => {
    const wrapper = mount(EmptyState, {
      props: { title: 'No slots yet' },
      slots: { default: '<a href="/agenda">Add a slot</a>' },
    })
    expect(wrapper.text()).toContain('No slots yet')
    expect(wrapper.find('a').text()).toBe('Add a slot')
  })
})

describe('useAsync', () => {
  it('tracks loading, data and error', async () => {
    let fail = true
    const state = useAsync(async () => {
      if (fail) throw new Error('boom')
      return 42
    })
    expect(state.loading.value).toBe(true)
    await vi.waitFor(() => expect(state.loading.value).toBe(false))
    expect(state.error.value.message).toBe('boom')

    fail = false
    await state.run()
    expect(state.error.value).toBeNull()
    expect(state.data.value).toBe(42)
  })

  it('ignores stale responses', async () => {
    const resolvers = []
    const state = useAsync(() => new Promise((resolve) => resolvers.push(resolve)), { immediate: false })
    const first = state.run()
    const second = state.run()
    resolvers[1]('new')
    await second
    resolvers[0]('old')
    await first
    expect(state.data.value).toBe('new')
    expect(state.loading.value).toBe(false)
  })
})
