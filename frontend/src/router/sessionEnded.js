import { onUnauthorized } from '../api/client'
import { useAuthStore } from '../stores/auth'

/**
 * Any 401 from the API while we think the user is signed in means the session
 * ended: forget the user and send them to log in with the "session ended"
 * notice, then back to where they were. One place for every screen (sessions,
 * onboarding, agenda, bookings...). Returns the unsubscribe function.
 */
export function handleSessionEnded(pinia, router) {
  return onUnauthorized(() => {
    const auth = useAuthStore(pinia)
    if (!auth.isAuthenticated) return
    auth.clear()
    const current = router.currentRoute.value
    if (current.name !== 'login') {
      router.push({ name: 'login', query: { redirect: current.fullPath, expired: '1' } })
    }
  })
}
