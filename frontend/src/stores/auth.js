import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { api, ensureCsrfCookie, unwrap } from '../api/client'
import { clearBookingKeys } from '../api/mentors'
import { resolveTimeZone } from '../utils/datetime'

// Signed-in user state. User = {id, name, email, role, timezone, created_at}.
export const useAuthStore = defineStore('auth', () => {
  const user = ref(null)
  const initialized = ref(false)
  /** Set when the session check failed for a reason other than "not logged in". */
  const sessionError = ref(null)
  let initRequest = null

  const isAuthenticated = computed(() => user.value !== null)
  const role = computed(() => user.value?.role ?? null)
  const isMentor = computed(() => role.value === 'mentor')
  const isMentee = computed(() => role.value === 'mentee')
  /** Zone used to display every date: the user's saved zone, else the browser's. */
  const timeZone = computed(() => resolveTimeZone(user.value?.timezone))

  /** Load the current session once. Safe to call from every navigation. */
  function init() {
    if (initialized.value) return Promise.resolve()
    if (!initRequest) {
      initRequest = fetchUser().finally(() => {
        initialized.value = true
        initRequest = null
      })
    }
    return initRequest
  }

  /** Re-read the session from the API. */
  async function fetchUser() {
    try {
      user.value = unwrap(await api.get('/api/user', { notifyUnauthorized: false }))
      sessionError.value = null
    } catch (error) {
      user.value = null
      sessionError.value = error.status === 401 ? null : error
    }
    return user.value
  }

  async function login({ email, password }) {
    await ensureCsrfCookie()
    user.value = unwrap(await api.post('/api/login', { email, password }))
    sessionError.value = null
    return user.value
  }

  /** payload: {name, email, password, password_confirmation, role, timezone} */
  async function register(payload) {
    await ensureCsrfCookie()
    user.value = unwrap(await api.post('/api/register', payload))
    sessionError.value = null
    return user.value
  }

  async function logout() {
    try {
      await api.post('/api/logout', undefined, { notifyUnauthorized: false })
    } catch (error) {
      // 401/419: the session already ended on the server, so we are logged out.
      // Anything else (offline, 500): keep the user, the session may still be live.
      if (error.status !== 401 && error.status !== 419) throw error
    }
    user.value = null
    clearBookingKeys()
  }

  /** PATCH /api/user with {name?, timezone?}. Role cannot change. */
  async function updateUser(changes) {
    user.value = unwrap(await api.patch('/api/user', changes))
    return user.value
  }

  /** Forget the user locally (e.g. after a 401 from any request). */
  function clear() {
    user.value = null
    clearBookingKeys()
  }

  return {
    user,
    initialized,
    sessionError,
    isAuthenticated,
    role,
    isMentor,
    isMentee,
    timeZone,
    init,
    fetchUser,
    login,
    register,
    logout,
    updateUser,
    clear,
  }
})
