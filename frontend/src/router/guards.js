// Control characters (URL parsers strip tab/CR/LF, so "/\t/evil.com" becomes
// "//evil.com") and backslashes (treated as "/" by browsers) are never allowed.
const UNSAFE_CHARS = /[\u0000-\u001F\u007F\\]/
const INTERNAL_ORIGIN = 'http://app.internal'

/**
 * Accept only same-app paths as post-login redirects ("/profile"), never
 * absolute or protocol-relative URLs ("https://evil", "//evil", "/\t/evil").
 * Returns the normalised path + query + hash, or null.
 */
export function safeRedirect(value) {
  if (typeof value !== 'string' || value === '') return null
  if (UNSAFE_CHARS.test(value)) return null
  if (!value.startsWith('/') || value.startsWith('//')) return null
  let url
  try {
    url = new URL(value, INTERNAL_ORIGIN)
  } catch {
    return null
  }
  if (url.origin !== INTERNAL_ORIGIN) return null
  const result = `${url.pathname}${url.search}${url.hash}`
  // Dot segments can collapse into a protocol-relative path:
  // "/..//evil.com" normalises to "//evil.com". Reject those, and check
  // that the returned value itself still resolves on the app origin.
  if (!result.startsWith('/') || result.startsWith('//')) return null
  if (new URL(result, INTERNAL_ORIGIN).origin !== INTERNAL_ORIGIN) return null
  return result
}

/**
 * Navigation guard. Route meta:
 * - requiresAuth: only signed-in users (others go to login with ?redirect=)
 * - guestOnly: only guests (signed-in users go to ?redirect= or home)
 * - roles: ['mentor'] / ['mentee'] limits a route to signed-in users with
 *   that role (implies requiresAuth, so guests are sent to login)
 */
export function createAuthGuard(getAuth) {
  return async function authGuard(to) {
    const auth = getAuth()
    await auth.init()

    const hasRoles = Array.isArray(to.meta.roles)
    if ((to.meta.requiresAuth || hasRoles) && !auth.isAuthenticated) {
      return { name: 'login', query: { redirect: to.fullPath } }
    }
    if (to.meta.guestOnly && auth.isAuthenticated) {
      return safeRedirect(to.query.redirect) ?? { name: 'home' }
    }
    if (hasRoles && !to.meta.roles.includes(auth.role)) {
      return { name: 'home' }
    }
    return true
  }
}
