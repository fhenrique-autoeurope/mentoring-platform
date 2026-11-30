/**
 * Accept only same-app paths as post-login redirects ("/profile"), never
 * absolute or protocol-relative URLs ("https://evil", "//evil").
 */
export function safeRedirect(value) {
  if (typeof value !== 'string') return null
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return null
  return value
}

/**
 * Navigation guard. Route meta:
 * - requiresAuth: only signed-in users (others go to login with ?redirect=)
 * - guestOnly: only guests (signed-in users go to ?redirect= or home)
 * - roles: ['mentor'] / ['mentee'] limits a signed-in route to a role
 */
export function createAuthGuard(getAuth) {
  return async function authGuard(to) {
    const auth = getAuth()
    await auth.init()

    if (to.meta.requiresAuth && !auth.isAuthenticated) {
      return { name: 'login', query: { redirect: to.fullPath } }
    }
    if (to.meta.guestOnly && auth.isAuthenticated) {
      return safeRedirect(to.query.redirect) ?? { name: 'home' }
    }
    if (Array.isArray(to.meta.roles) && auth.isAuthenticated && !to.meta.roles.includes(auth.role)) {
      return { name: 'home' }
    }
    return true
  }
}
