<script setup>
import { nextTick, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { useDateTime } from '../composables/useDateTime'
import { navigationError } from '../router/navigationError'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const { timeZoneLabel } = useDateTime()

const main = ref(null)
const loggingOut = ref(false)
const retrying = ref(false)
const logoutError = ref('')

// After each in-app navigation, move focus to the main region so keyboard and
// screen-reader users start at the new page content (not on the old link).
let firstLoad = true
watch(
  () => route.fullPath,
  async () => {
    if (firstLoad) {
      firstLoad = false
      return
    }
    await nextTick()
    main.value?.focus({ preventScroll: true })
  },
)

// Re-check the session after a failed check (offline, 500). When it now
// succeeds, re-run the route guard: a signed-in user who was sent to the
// guest-only login page goes on to ?redirect= (or home), and a guest on a
// protected page goes to login.
async function retrySession() {
  retrying.value = true
  try {
    await auth.fetchUser()
    if (!auth.sessionError) {
      await router.replace({ path: route.path, query: route.query, hash: route.hash, force: true })
    }
  } finally {
    retrying.value = false
  }
}

// Opening a page failed (its code could not be loaded): try the same page again.
const reopening = ref(false)
async function reopen() {
  const target = navigationError.value?.to
  if (!target) {
    navigationError.value = null
    return
  }
  reopening.value = true
  // Mark the attempt: if it fails again the router error handler does a full page load.
  navigationError.value = { ...navigationError.value, retrying: true }
  try {
    await router.push(target)
  } catch {
    // A failed attempt is already handled by the router error handler (the banner
    // shows again, or the page does a full reload): nothing more to do here, and
    // it must not escape as an unhandled promise rejection.
  } finally {
    reopening.value = false
  }
}

async function logout() {
  loggingOut.value = true
  logoutError.value = ''
  try {
    await auth.logout()
    await router.push({ name: 'home' })
  } catch (error) {
    logoutError.value = error.message
  } finally {
    loggingOut.value = false
  }
}
</script>

<template>
  <a class="skip-link" href="#main">Skip to content</a>
  <header class="site-header">
    <div class="container site-header__inner">
      <RouterLink class="brand" :to="{ name: 'home' }">Mentoring</RouterLink>
      <nav aria-label="Main">
        <ul class="nav">
          <template v-if="auth.isAuthenticated">
            <li v-if="auth.isMentor"><RouterLink :to="{ name: 'agenda' }">My agenda</RouterLink></li>
            <li v-else><RouterLink :to="{ name: 'mentors' }">Find mentors</RouterLink></li>
            <li><RouterLink :to="{ name: 'sessions' }">My sessions</RouterLink></li>
            <li><RouterLink :to="{ name: 'profile-edit' }">My profile</RouterLink></li>
            <li class="nav__user">
              <span>{{ auth.user.name }}</span>
              <span class="badge">{{ auth.role }}</span>
            </li>
            <li>
              <button type="button" class="btn btn--link" :disabled="loggingOut" @click="logout">
                {{ loggingOut ? 'Logging out…' : 'Log out' }}
              </button>
            </li>
          </template>
          <template v-else>
            <li><RouterLink :to="{ name: 'mentors' }">Find mentors</RouterLink></li>
            <li><RouterLink :to="{ name: 'login' }">Log in</RouterLink></li>
            <li><RouterLink class="btn btn--primary" :to="{ name: 'register' }">Sign up</RouterLink></li>
          </template>
        </ul>
      </nav>
    </div>
  </header>

  <div v-if="auth.sessionError" class="container">
    <p class="alert alert--warning" role="status">
      We could not check whether you are logged in ({{ auth.sessionError.message }})
      <button type="button" class="btn btn--link" :disabled="retrying" @click="retrySession">Retry</button>
    </p>
  </div>
  <div v-if="navigationError" class="container">
    <p class="alert alert--error" role="alert">
      {{ navigationError.message }}
      <button type="button" class="btn btn--link" :disabled="reopening" @click="reopen">Try again</button>
    </p>
  </div>
  <div v-if="logoutError" class="container">
    <p class="alert alert--error" role="alert">{{ logoutError }}</p>
  </div>

  <main id="main" ref="main" class="container site-main" tabindex="-1">
    <slot />
  </main>

  <footer class="site-footer">
    <div class="container">
      <p>
        Times are shown in <strong>{{ timeZoneLabel }}</strong>.
        <template v-if="!auth.isAuthenticated">(your browser's time zone)</template>
      </p>
    </div>
  </footer>
</template>
