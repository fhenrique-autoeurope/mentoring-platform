<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { cancelSession, listSessions } from '../api/bookings'
import EmptyState from '../components/EmptyState.vue'
import ErrorState from '../components/ErrorState.vue'
import LoadingState from '../components/LoadingState.vue'
import LocalDateTime from '../components/LocalDateTime.vue'
import { CANCELLATION_RULES } from '../config/cancellationRules'
import { formatMinutes } from '../config/slotRules'
import { useAsync } from '../composables/useAsync'
import { useDateTime } from '../composables/useDateTime'
import { useAuthStore } from '../stores/auth'
import { bookingTotalCents } from '../utils/booking'
import { timeZoneLabel } from '../utils/datetime'
import { formatPrice } from '../utils/money'
import { cancellationState, isInProgress, otherParticipant, splitSessions } from '../utils/sessions'

// My sessions: the signed-in user's bookings (mentee: GET /api/bookings,
// mentor: GET /api/me/bookings). Both sides see the same session; a change by
// the other person shows up the next time this page loads (no notifications).
const auth = useAuthStore()
const dt = useDateTime()

const now = ref(Date.now())
const { data: bookings, loading, error, run } = useAsync(async () => {
  const list = await listSessions(auth.role)
  now.value = Date.now()
  return list
})

// Keep "now" current on a page that stays open: every 30 seconds, and when
// the tab comes back into view, so a session that passes the cancellation
// cutoff (or starts) stops offering Cancel without a reload.
const TICK_MS = 30_000
let timer = null
function tick() {
  now.value = Date.now()
}
function onVisible() {
  if (!document.hidden) tick()
}
onMounted(() => {
  timer = setInterval(tick, TICK_MS)
  document.addEventListener('visibilitychange', onVisible)
  window.addEventListener('focus', tick)
})
onBeforeUnmount(() => {
  clearInterval(timer)
  document.removeEventListener('visibilitychange', onVisible)
  window.removeEventListener('focus', tick)
})

const groups = computed(() => splitSessions(bookings.value ?? [], now.value))
const total = computed(() => bookings.value?.length ?? 0)
const cutoffText = computed(() => {
  const h = CANCELLATION_RULES.cutoffHours
  return `${h} hour${h === 1 ? '' : 's'}`
})
const roleName = computed(() => (auth.isMentor ? 'mentee' : 'mentor'))

function priceText(booking) {
  const cents = bookingTotalCents(booking)
  if (cents === null) return ''
  return cents === 0 ? 'Free' : formatPrice(cents, booking.currency)
}

/** Plain-text time of a session, for names read by screen readers. */
function whenText(booking) {
  return dt.formatRange(booking.starts_at, booking.ends_at)
}

function who(booking) {
  return otherParticipant(booking, auth.role)
}

function cancelInfo(booking) {
  return cancellationState(booking, now.value)
}

// --- cancel flow: explain first, then confirm, then show the result ---
const confirmingId = ref(null)
const cancellingId = ref(null)
const cancelError = ref('')
const result = ref('')
const panels = ref({})
const cancelButtons = ref({})
const resultEl = ref(null)
const errorEl = ref(null)
// True when the message was reached by moving keyboard focus to it. Such a
// message is read once, on focus; a live-region role on top would read it
// twice. A message nobody moved focus to keeps its role so it is announced.
const messageFocused = ref(false)

// After the explanation closes or a result is shown, put keyboard focus
// somewhere useful: the cancelled action's button, or the message itself.
async function focusMessage() {
  messageFocused.value = true
  await nextTick()
  ;(resultEl.value ?? errorEl.value)?.focus()
}

// If the cutoff passes while the explanation is open, close it and say why.
watch(now, () => {
  const open = (bookings.value ?? []).find((b) => b.id === confirmingId.value)
  if (open && !cancellationState(open, now.value).allowed) {
    // Keyboard focus is only moved when it is inside the panel that is about to
    // disappear (it would be lost); otherwise the page does not move it unprompted
    // and the message is announced through its live-region role.
    const focusWasInside = Boolean(panels.value[open.id]?.contains(document.activeElement))
    confirmingId.value = null
    result.value = ''
    messageFocused.value = false
    cancelError.value = `This session now starts in less than ${cutoffText.value}, so it can no longer be cancelled here.`
    if (focusWasInside) focusMessage()
  }
})

async function askCancel(booking) {
  cancelError.value = ''
  result.value = ''
  messageFocused.value = false
  confirmingId.value = booking.id
  await nextTick()
  panels.value[booking.id]?.focus()
}

async function keepSession() {
  const id = confirmingId.value
  confirmingId.value = null
  await nextTick()
  cancelButtons.value[id]?.focus()
}

async function confirmCancel(booking) {
  cancellingId.value = booking.id
  cancelError.value = ''
  try {
    await cancelSession(booking.id)
    result.value = `Your session with ${who(booking)?.name ?? 'the other person'} was cancelled. The time is open again for other mentees.`
  } catch (err) {
    // 409: too late (or already started); 404/403: it changed. Show the reason, then refresh.
    cancelError.value = err.message
  } finally {
    cancellingId.value = null
    confirmingId.value = null
    await run()
    await focusMessage()
  }
}
</script>

<template>
  <section class="stack">
    <h1>My sessions</h1>
    <p class="muted">
      Times are shown in your time zone, {{ timeZoneLabel(auth.timeZone) }}. Changes made by the other person
      show here the next time you open this page.
    </p>

    <p
      v-if="result"
      ref="resultEl"
      class="alert alert--success"
      :role="messageFocused ? undefined : 'status'"
      tabindex="-1"
    >
      {{ result }}
    </p>
    <p
      v-if="cancelError"
      ref="errorEl"
      class="alert alert--error"
      :role="messageFocused ? undefined : 'alert'"
      tabindex="-1"
    >
      {{ cancelError }}
    </p>

    <div v-if="error && bookings" class="alert alert--warning stack" role="alert">
      <p>We could not refresh your sessions, so the list below may be out of date.</p>
      <p><button type="button" class="btn" :disabled="loading" @click="run">Try again</button></p>
    </div>

    <LoadingState v-if="loading && !bookings" label="Loading your sessions…" />
    <ErrorState v-else-if="error && !bookings" title="We could not load your sessions" :error="error" @retry="run" />

    <template v-else-if="bookings">
      <EmptyState
        v-if="total === 0"
        title="You have no bookings yet"
        :message="
          auth.isMentor
            ? 'When a mentee books one of your free times, the session appears here.'
            : 'Find a mentor and book a free time. Your sessions will be listed here.'
        "
      >
        <RouterLink v-if="auth.isMentor" class="btn" :to="{ name: 'agenda' }">Open my agenda</RouterLink>
        <RouterLink v-else class="btn btn--primary" :to="{ name: 'mentors' }">Find mentors</RouterLink>
      </EmptyState>

      <template v-else>
        <section aria-labelledby="upcoming-title" class="stack">
          <h2 id="upcoming-title">Upcoming</h2>
          <EmptyState
            v-if="!groups.upcoming.length"
            title="No upcoming sessions"
            :message="auth.isMentor ? 'New bookings on your free times will appear here.' : 'Book another time with a mentor.'"
          >
            <RouterLink v-if="auth.isMentor" class="btn" :to="{ name: 'agenda' }">Open my agenda</RouterLink>
            <RouterLink v-else class="btn" :to="{ name: 'mentors' }">Find mentors</RouterLink>
          </EmptyState>
          <ul v-else class="session-list" aria-label="Upcoming sessions">
            <li v-for="booking in groups.upcoming" :key="booking.id" class="card stack session">
              <div class="session__head">
                <h3>
                  <RouterLink v-if="who(booking)" :to="{ name: 'profile-public', params: { id: who(booking).id } }">
                    {{ who(booking).name }}
                  </RouterLink>
                  <template v-else>Unknown {{ roleName }}</template>
                  <span class="visually-hidden"> ({{ roleName }})</span>
                </h3>
                <span v-if="isInProgress(booking, now)" class="badge">In progress</span>
              </div>
              <p><LocalDateTime :value="booking.starts_at" :end="booking.ends_at" /></p>
              <p class="muted">
                {{ formatMinutes(booking.duration_minutes) }}
                <template v-if="priceText(booking)"> · <strong>{{ priceText(booking) }}</strong></template>
              </p>

              <template v-if="cancelInfo(booking).allowed">
                <p v-if="confirmingId !== booking.id">
                  <button
                    :ref="(el) => (cancelButtons[booking.id] = el)"
                    type="button"
                    class="btn"
                    @click="askCancel(booking)"
                  >
                    Cancel session<span class="visually-hidden"> with {{ who(booking)?.name }}, {{ whenText(booking) }}</span>
                  </button>
                  <span class="muted">
                    You can cancel until <LocalDateTime :value="cancelInfo(booking).deadline" />.
                  </span>
                </p>
                <div
                  v-else
                  :ref="(el) => (panels[booking.id] = el)"
                  class="alert alert--warning stack"
                  role="group"
                  tabindex="-1"
                  :aria-labelledby="`cancel-title-${booking.id}`"
                >
                  <p :id="`cancel-title-${booking.id}`" class="state__title">
                    Cancel this session with {{ who(booking)?.name }} on {{ whenText(booking) }}?
                  </p>
                  <p>
                    The session is cancelled for both of you and the time becomes free again for other mentees.
                    {{ auth.isMentor ? 'The mentee' : 'The mentor' }} sees it as cancelled the next time they open
                    this page; no message is sent. This cannot be undone: to meet again, a new booking is needed.
                  </p>
                  <p class="muted">Sessions can be cancelled up to {{ cutoffText }} before they start.</p>
                  <p class="actions">
                    <button
                      type="button"
                      class="btn btn--danger"
                      :disabled="cancellingId === booking.id"
                      @click="confirmCancel(booking)"
                    >
                      {{ cancellingId === booking.id ? 'Cancelling…' : 'Yes, cancel the session' }}
                    </button>
                    <button type="button" class="btn" :disabled="cancellingId === booking.id" @click="keepSession">
                      Keep the session
                    </button>
                  </p>
                </div>
              </template>
              <p v-else-if="cancelInfo(booking).reason === 'cutoff'" class="muted">
                This session starts in less than {{ cutoffText }}, so it can no longer be cancelled here.
              </p>
            </li>
          </ul>
        </section>

        <section aria-labelledby="past-title" class="stack">
          <h2 id="past-title">Past and cancelled</h2>
          <EmptyState
            v-if="!groups.past.length"
            title="No past sessions yet"
            message="Sessions that have ended or were cancelled are listed here."
          />
          <ul v-else class="session-list" aria-label="Past and cancelled sessions">
            <li v-for="booking in groups.past" :key="booking.id" class="card stack session">
              <div class="session__head">
                <h3>
                  <RouterLink v-if="who(booking)" :to="{ name: 'profile-public', params: { id: who(booking).id } }">
                    {{ who(booking).name }}
                  </RouterLink>
                  <template v-else>Unknown {{ roleName }}</template>
                  <span class="visually-hidden"> ({{ roleName }})</span>
                </h3>
                <span v-if="booking.status === 'cancelled'" class="badge">Cancelled</span>
                <span v-else class="badge">Done</span>
              </div>
              <p><LocalDateTime :value="booking.starts_at" :end="booking.ends_at" /></p>
              <p class="muted">
                {{ formatMinutes(booking.duration_minutes) }}
                <template v-if="priceText(booking)"> · <strong>{{ priceText(booking) }}</strong></template>
              </p>
            </li>
          </ul>
        </section>
      </template>
    </template>
  </section>
</template>

<style scoped>
.session-list {
  display: grid;
  gap: 1rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.session__head {
  display: flex;
  gap: 0.75rem;
  align-items: center;
  justify-content: space-between;
}
</style>
