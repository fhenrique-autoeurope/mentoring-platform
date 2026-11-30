import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from './auth'

const mentor = { id: 1, name: 'Ana', email: 'ana@example.com', role: 'mentor', timezone: 'Asia/Tokyo' }

function json(status, body) {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('auth store', () => {
  let fetchMock

  beforeEach(() => {
    setActivePinia(createPinia())
    document.cookie = 'XSRF-TOKEN=t; path=/'
    fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => vi.unstubAllGlobals())

  it('loads the session once, even when called concurrently', async () => {
    fetchMock.mockResolvedValue(json(200, { data: mentor }))
    const auth = useAuthStore()
    await Promise.all([auth.init(), auth.init()])
    await auth.init()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(auth.initialized).toBe(true)
    expect(auth.isAuthenticated).toBe(true)
    expect(auth.isMentor).toBe(true)
    expect(auth.timeZone).toBe('Asia/Tokyo')
  })

  it('treats 401 as a guest, without a session error', async () => {
    fetchMock.mockResolvedValue(json(401, { message: 'Unauthenticated.' }))
    const auth = useAuthStore()
    await auth.init()
    expect(auth.isAuthenticated).toBe(false)
    expect(auth.sessionError).toBeNull()
  })

  it('records a session error when the API is unreachable', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    const auth = useAuthStore()
    await auth.init()
    expect(auth.isAuthenticated).toBe(false)
    expect(auth.sessionError?.isNetworkError).toBe(true)
  })

  it('falls back to a valid zone when the user has none or an invalid one', async () => {
    fetchMock.mockResolvedValue(json(200, { data: { ...mentor, timezone: 'Not/AZone' } }))
    const auth = useAuthStore()
    await auth.init()
    expect(auth.timeZone).not.toBe('Not/AZone')
    expect(() => new Intl.DateTimeFormat('en', { timeZone: auth.timeZone })).not.toThrow()
  })

  it('logs in and stores the user', async () => {
    fetchMock.mockResolvedValue(json(200, { data: mentor }))
    const auth = useAuthStore()
    await auth.login({ email: 'ana@example.com', password: 'password1' })
    expect(fetchMock.mock.calls[0][0]).toBe('/api/login')
    expect(auth.user).toEqual(mentor)
  })

  it('registers and stores the user', async () => {
    const mentee = { ...mentor, id: 2, role: 'mentee' }
    fetchMock.mockResolvedValue(json(201, { data: mentee }))
    const auth = useAuthStore()
    await auth.register({ name: 'B', email: 'b@x.io', password: 'password1', password_confirmation: 'password1', role: 'mentee', timezone: 'UTC' })
    expect(fetchMock.mock.calls[0][0]).toBe('/api/register')
    expect(auth.isMentee).toBe(true)
  })

  it('clears the user on logout, even if the session already expired', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { data: mentor }))
    const auth = useAuthStore()
    await auth.init()
    fetchMock.mockResolvedValueOnce(json(401, { message: 'Unauthenticated.' }))
    await auth.logout()
    expect(auth.isAuthenticated).toBe(false)
  })

  it('keeps the user when logout fails for another reason', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { data: mentor }))
    const auth = useAuthStore()
    await auth.init()
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await expect(auth.logout()).rejects.toThrow(/could not reach/)
    // The server session may still be live, so do not pretend we logged out.
    expect(auth.isAuthenticated).toBe(true)
  })
})
