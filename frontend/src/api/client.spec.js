import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, api, ensureCsrfCookie, onUnauthorized, readCookie, unwrap } from './client'

function jsonResponse(status, body) {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function clearCookies() {
  for (const c of document.cookie.split('; ')) {
    const name = c.split('=')[0]
    if (name) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`
  }
}

describe('api client', () => {
  let fetchMock

  beforeEach(() => {
    clearCookies()
    fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('sends JSON GET requests with same-origin credentials and a query string', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { data: { ok: true } }))
    const body = await api.get('/api/mentors', { query: { skill: 'vue', page: 2, empty: '', none: null } })
    expect(unwrap(body)).toEqual({ ok: true })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/mentors?skill=vue&page=2')
    expect(init.method).toBe('GET')
    expect(init.credentials).toBe('same-origin')
    expect(init.headers.Accept).toBe('application/json')
    expect(init.headers['X-XSRF-TOKEN']).toBeUndefined()
  })

  it('fetches the CSRF cookie before the first mutating request and sends the token', async () => {
    fetchMock.mockImplementation(async (url) => {
      if (url === '/sanctum/csrf-cookie') {
        document.cookie = 'XSRF-TOKEN=abc%3D123; path=/'
        return new Response(null, { status: 204 })
      }
      return jsonResponse(200, { data: { id: 1 } })
    })
    await api.post('/api/login', { email: 'a@b.c', password: 'secret123' })
    expect(fetchMock.mock.calls[0][0]).toBe('/sanctum/csrf-cookie')
    const [url, init] = fetchMock.mock.calls[1]
    expect(url).toBe('/api/login')
    expect(init.headers['X-XSRF-TOKEN']).toBe('abc=123')
    expect(init.headers['Content-Type']).toBe('application/json')
    expect(JSON.parse(init.body)).toEqual({ email: 'a@b.c', password: 'secret123' })
  })

  it('does not refetch the CSRF cookie when it already exists', async () => {
    document.cookie = 'XSRF-TOKEN=tok; path=/'
    fetchMock.mockResolvedValue(jsonResponse(200, { data: null }))
    await api.put('/api/profile', { bio: 'hi' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][1].headers['X-XSRF-TOKEN']).toBe('tok')
  })

  it('shares one CSRF request between concurrent callers', async () => {
    fetchMock.mockImplementation(async () => {
      document.cookie = 'XSRF-TOKEN=x; path=/'
      return new Response(null, { status: 204 })
    })
    await Promise.all([ensureCsrfCookie(), ensureCsrfCookie()])
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('refreshes the CSRF cookie and retries once on 419', async () => {
    document.cookie = 'XSRF-TOKEN=old; path=/'
    fetchMock
      .mockResolvedValueOnce(jsonResponse(419, { message: 'CSRF token mismatch.' }))
      .mockImplementationOnce(async () => {
        document.cookie = 'XSRF-TOKEN=new; path=/'
        return new Response(null, { status: 204 })
      })
      .mockResolvedValueOnce(jsonResponse(200, { data: { saved: true } }))
    const body = await api.patch('/api/profile', { bio: 'x' })
    expect(unwrap(body)).toEqual({ saved: true })
    expect(fetchMock.mock.calls[1][0]).toBe('/sanctum/csrf-cookie')
    expect(fetchMock.mock.calls[2][1].headers['X-XSRF-TOKEN']).toBe('new')
  })

  it('throws ApiError with Laravel validation errors on 422', async () => {
    document.cookie = 'XSRF-TOKEN=t; path=/'
    fetchMock.mockResolvedValue(
      jsonResponse(422, {
        message: 'The email field is required.',
        errors: { email: ['The email field is required.'], password: ['Too short.'] },
      }),
    )
    const error = await api.post('/api/register', {}).catch((e) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(422)
    expect(error.isValidationError).toBe(true)
    expect(error.message).toBe('The email field is required.')
    expect(error.fieldError('password')).toBe('Too short.')
    expect(error.fieldError('name')).toBe('')
  })

  it('uses friendly messages for server, throttle and network failures', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(500, { message: 'SQLSTATE[HY000] stack trace' }))
    const server = await api.get('/api/x').catch((e) => e)
    expect(server.message).toBe('Something went wrong on our side. Please try again.')

    fetchMock.mockResolvedValueOnce(jsonResponse(429, {}))
    const throttled = await api.get('/api/x').catch((e) => e)
    expect(throttled.message).toMatch(/Too many attempts/)

    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const offline = await api.get('/api/x').catch((e) => e)
    expect(offline.isNetworkError).toBe(true)
    expect(offline.message).toMatch(/could not reach the server/)
  })

  it('keeps user-facing server messages for 403 and 429 (e.g. lockout seconds)', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(429, { message: 'Too many login attempts. Please try again in 59 seconds.' }),
    )
    const throttled = await api.get('/api/x').catch((e) => e)
    expect(throttled.message).toBe('Too many login attempts. Please try again in 59 seconds.')

    fetchMock.mockResolvedValueOnce(jsonResponse(403, { message: 'Only mentors can manage slots.' }))
    const forbidden = await api.get('/api/x').catch((e) => e)
    expect(forbidden.message).toBe('Only mentors can manage slots.')

    fetchMock.mockResolvedValueOnce(jsonResponse(403, {}))
    const bare = await api.get('/api/x').catch((e) => e)
    expect(bare.message).toBe('You do not have permission to do that.')
  })

  it('notifies 401 listeners unless told not to', async () => {
    const listener = vi.fn()
    const off = onUnauthorized(listener)
    fetchMock.mockImplementation(async () => jsonResponse(401, { message: 'Unauthenticated.' }))

    await api.get('/api/profile').catch(() => {})
    expect(listener).toHaveBeenCalledTimes(1)

    await api.get('/api/user', { notifyUnauthorized: false }).catch(() => {})
    expect(listener).toHaveBeenCalledTimes(1)

    off()
    await api.get('/api/profile').catch(() => {})
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('handles 204 No Content', async () => {
    document.cookie = 'XSRF-TOKEN=t; path=/'
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }))
    expect(await api.post('/api/logout')).toBeNull()
  })

  it('reads and decodes cookies', () => {
    document.cookie = 'XSRF-TOKEN=a%2Fb; path=/'
    expect(readCookie('XSRF-TOKEN')).toBe('a/b')
    expect(readCookie('missing')).toBeNull()
  })
})
