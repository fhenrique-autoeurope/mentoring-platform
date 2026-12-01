// Thin fetch wrapper for the Laravel API.
//
// The Vite dev server proxies /api and /sanctum to Laravel, so the SPA and the
// API share one origin and use Sanctum cookie (session) auth:
//   1. GET /sanctum/csrf-cookie sets the XSRF-TOKEN cookie.
//   2. Every mutating request sends that token back in X-XSRF-TOKEN.
// Responses are JSON. Successful bodies are wrapped as {data: ...}; use
// `unwrap()` to get the payload. Failures throw an ApiError.

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

const FRIENDLY_MESSAGES = {
  0: 'We could not reach the server. Check your connection and try again.',
  401: 'Please log in to continue.',
  403: 'You do not have permission to do that.',
  404: 'We could not find what you were looking for.',
  419: 'Your session expired. Please try again.',
  422: 'Please check the highlighted fields.',
  429: 'Too many attempts. Please wait a minute and try again.',
  500: 'Something went wrong on our side. Please try again.',
}

export class ApiError extends Error {
  constructor(message, { status = 0, errors = {}, data = null } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    /** Laravel validation errors: { field: ["message", ...] } */
    this.errors = errors && typeof errors === 'object' ? errors : {}
    this.data = data
  }

  get isNetworkError() {
    return this.status === 0
  }

  get isValidationError() {
    return this.status === 422
  }

  /** First validation message for `field`, or ''. */
  fieldError(field) {
    const messages = this.errors[field]
    return Array.isArray(messages) ? messages[0] ?? '' : messages ?? ''
  }
}

function messageFor(status, body) {
  const serverMessage = body && typeof body === 'object' && typeof body.message === 'string' ? body.message : ''
  // Validation, conflict, permission and throttle messages from the API are
  // written for users (e.g. "Too many login attempts. Please try again in 59
  // seconds."). Other statuses get our own wording so internals never leak.
  if ([403, 409, 422, 429].includes(status) && serverMessage) return serverMessage
  if (FRIENDLY_MESSAGES[status]) return FRIENDLY_MESSAGES[status]
  if (status >= 500) return FRIENDLY_MESSAGES[500]
  return serverMessage || 'The request failed. Please try again.'
}

export function readCookie(name) {
  if (typeof document === 'undefined') return null
  const prefix = `${name}=`
  const entry = document.cookie.split('; ').find((c) => c.startsWith(prefix))
  return entry ? decodeURIComponent(entry.slice(prefix.length)) : null
}

let csrfRequest = null

/** Make sure the XSRF-TOKEN cookie exists (or refresh it with force). */
export async function ensureCsrfCookie({ force = false } = {}) {
  if (!force && readCookie('XSRF-TOKEN')) return
  if (!csrfRequest) {
    csrfRequest = fetch('/sanctum/csrf-cookie', {
      credentials: 'same-origin',
      headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    })
      .then((res) => {
        if (!res.ok) throw new ApiError(messageFor(res.status, null), { status: res.status })
      })
      .catch((err) => {
        if (err instanceof ApiError) throw err
        throw new ApiError(FRIENDLY_MESSAGES[0], { status: 0 })
      })
      .finally(() => {
        csrfRequest = null
      })
  }
  return csrfRequest
}

const unauthorizedListeners = new Set()

/** Called with the ApiError whenever a request gets a 401. Returns an unsubscribe function. */
export function onUnauthorized(listener) {
  unauthorizedListeners.add(listener)
  return () => unauthorizedListeners.delete(listener)
}

function buildUrl(path, query) {
  if (!query) return path
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue
    if (Array.isArray(value)) value.forEach((v) => params.append(`${key}[]`, v))
    else params.append(key, value)
  }
  const qs = params.toString()
  return qs ? `${path}${path.includes('?') ? '&' : '?'}${qs}` : path
}

async function parseBody(res) {
  if (res.status === 204) return null
  const text = await res.text()
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return { message: text }
  }
}

/**
 * Send a request. Options:
 * - body: JSON-serialisable payload
 * - query: object turned into a query string (empty values skipped)
 * - signal: AbortSignal
 * - headers: extra request headers (e.g. Idempotency-Key)
 * - notifyUnauthorized: set false to skip the global 401 listeners (default true)
 */
export async function request(method, path, options = {}) {
  const { body, query, signal, headers: extraHeaders, notifyUnauthorized = true, retryOnCsrf = true } = options
  const verb = method.toUpperCase()
  const mutating = MUTATING.has(verb)
  if (mutating) await ensureCsrfCookie()

  const headers = { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest', ...extraHeaders }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const token = readCookie('XSRF-TOKEN')
  if (mutating && token) headers['X-XSRF-TOKEN'] = token

  let res
  try {
    res = await fetch(buildUrl(path, query), {
      method: verb,
      headers,
      credentials: 'same-origin',
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    })
  } catch (err) {
    if (err?.name === 'AbortError') throw err
    console.error('[API] Network error:', method, path, err)
    throw new ApiError(FRIENDLY_MESSAGES[0], { status: 0 })
  }

  // CSRF token mismatch (expired session cookie): refresh once and retry.
  if (res.status === 419 && mutating && retryOnCsrf) {
    await ensureCsrfCookie({ force: true })
    return request(method, path, { ...options, retryOnCsrf: false })
  }

  const data = await parseBody(res)
  if (!res.ok) {
    const error = new ApiError(messageFor(res.status, data), {
      status: res.status,
      errors: data?.errors,
      data,
    })
    console.error('[API] Request failed:', method, path, res.status, data?.message || data)
    if (res.status === 401 && notifyUnauthorized) unauthorizedListeners.forEach((fn) => fn(error))
    throw error
  }
  return data
}

/** Payload of a `{data: ...}` response (or the body itself if not wrapped). */
export function unwrap(body) {
  return body && typeof body === 'object' && 'data' in body ? body.data : body
}

export const api = {
  get: (path, options) => request('GET', path, options),
  post: (path, body, options) => request('POST', path, { ...options, body }),
  put: (path, body, options) => request('PUT', path, { ...options, body }),
  patch: (path, body, options) => request('PATCH', path, { ...options, body }),
  delete: (path, options) => request('DELETE', path, options),
}
