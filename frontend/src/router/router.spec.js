import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createAppRouter } from './index'
import { createAuthGuard, safeRedirect } from './guards'
import { useAuthStore } from '../stores/auth'

function fakeAuth(user = null) {
  return {
    init: async () => {},
    isAuthenticated: user !== null,
    role: user?.role ?? null,
  }
}

describe('safeRedirect', () => {
  it('accepts in-app paths only', () => {
    expect(safeRedirect('/profile')).toBe('/profile')
    expect(safeRedirect('/users/3?tab=slots')).toBe('/users/3?tab=slots')
    expect(safeRedirect('https://evil.example')).toBeNull()
    expect(safeRedirect('//evil.example')).toBeNull()
    expect(safeRedirect('/\\evil.example')).toBeNull()
    expect(safeRedirect(undefined)).toBeNull()
    expect(safeRedirect(['/a'])).toBeNull()
  })

  it('rejects control characters and backslashes anywhere', () => {
    // URL parsers strip tab/CR/LF: "/\t/evil.com" would resolve to https://evil.com/
    for (const value of ['/\t/evil.com', '/\n/evil.com', '/\r/evil.com', '/\u0000/x', '/a\u007Fb', '/a\\b', '/x/\\\\evil.com']) {
      expect(safeRedirect(value), JSON.stringify(value)).toBeNull()
    }
  })

  it('rejects dot segments that normalise to a protocol-relative URL', () => {
    for (const value of ['/..//evil.com', '/.//evil.com', '/a/..//evil.com', '/%2e%2e//evil.com', '/./..//evil.com/x?y#z']) {
      expect(safeRedirect(value), value).toBeNull()
    }
  })

  it('only returns values that stay on the app origin when resolved', () => {
    for (const value of ['/profile', '/users/3?tab=slots#top', '/a/../b', '/%2F%2Fevil.com']) {
      const result = safeRedirect(value)
      expect(result, value).not.toBeNull()
      expect(new URL(result, 'https://app.example').origin).toBe('https://app.example')
    }
    expect(safeRedirect('/a/../b')).toBe('/b')
  })
})

describe('auth guard', () => {
  const route = (meta, extra = {}) => ({ meta, fullPath: '/x', query: {}, ...extra })

  it('sends guests from protected routes to login with a redirect back', async () => {
    const guard = createAuthGuard(() => fakeAuth())
    expect(await guard(route({ requiresAuth: true }, { fullPath: '/profile' }))).toEqual({
      name: 'login',
      query: { redirect: '/profile' },
    })
  })

  it('lets signed-in users through protected routes', async () => {
    const guard = createAuthGuard(() => fakeAuth({ role: 'mentee' }))
    expect(await guard(route({ requiresAuth: true }))).toBe(true)
  })

  it('sends signed-in users away from guest-only pages', async () => {
    const guard = createAuthGuard(() => fakeAuth({ role: 'mentor' }))
    expect(await guard(route({ guestOnly: true }))).toEqual({ name: 'home' })
    expect(await guard(route({ guestOnly: true }, { query: { redirect: '/profile' } }))).toBe('/profile')
    expect(await guard(route({ guestOnly: true }, { query: { redirect: 'https://evil' } }))).toEqual({
      name: 'home',
    })
  })

  it('sends guests to login on role routes even without requiresAuth', async () => {
    const guard = createAuthGuard(() => fakeAuth())
    expect(await guard(route({ roles: ['mentor'] }, { fullPath: '/agenda' }))).toEqual({
      name: 'login',
      query: { redirect: '/agenda' },
    })
  })

  it('limits role-specific routes', async () => {
    const mentee = createAuthGuard(() => fakeAuth({ role: 'mentee' }))
    const mentor = createAuthGuard(() => fakeAuth({ role: 'mentor' }))
    const meta = { requiresAuth: true, roles: ['mentor'] }
    expect(await mentee(route(meta))).toEqual({ name: 'home' })
    expect(await mentor(route(meta))).toBe(true)
  })
})

describe('app router', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  })

  function routerWith(user) {
    const auth = useAuthStore()
    auth.user = user
    auth.initialized = true
    return createAppRouter(createMemoryHistory())
  }

  it('redirects a guest from /profile to /login?redirect=/profile', async () => {
    const router = routerWith(null)
    await router.push('/profile')
    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.redirect).toBe('/profile')
  })

  it('shows the not-found route for unknown paths and sets the title', async () => {
    const router = routerWith(null)
    await router.push('/nope/nothing')
    expect(router.currentRoute.value.name).toBe('not-found')
    expect(document.title).toBe('Page not found · Mentoring')
  })

  it('matches public profiles by numeric id only', async () => {
    const router = routerWith(null)
    await router.push('/users/42')
    expect(router.currentRoute.value.name).toBe('profile-public')
    await router.push('/users/abc')
    expect(router.currentRoute.value.name).toBe('not-found')
  })
})
