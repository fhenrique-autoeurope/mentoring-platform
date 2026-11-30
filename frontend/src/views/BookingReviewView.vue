<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { api, unwrap } from '../api/client'
import { bookingKeyFor, createBookings, forgetBookingKey, listMentorSlots } from '../api/mentors'
import EmptyState from '../components/EmptyState.vue'
import ErrorState from '../components/ErrorState.vue'
import LoadingState from '../components/LoadingState.vue'
import LocalDateTime from '../components/LocalDateTime.vue'
import { formatMinutes } from '../config/slotRules'
import { useAuthStore } from '../stores/auth'
import { bookingPrice, bookingTotalCents, checkSelection } from '../utils/booking'
import { timeZoneLabel } from '../utils/datetime'
import { formatPrice } from '../utils/money'

// Final review before booking: /users/:id/book?slots=8,9. The slots are read
// again from the API, so a reload works and a slot that was taken meanwhile is
// caught before the mentee confirms.

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const mentorId = computed(() => Number(route.params.id))
const wantedIds = computed(() => {
  const raw = Array.isArray(route.query.slots) ? route.query.slots[0] : route.query.slots
  const ids = String(raw ?? '')
    .split(',')
    .filter((part) => /^\d+$/.test(part))
    .map(Number)
  return [...new Set(ids)]
})

const loading = ref(true)
const loadError = ref(null)
const profile = ref(null)
const selection = ref(null)
const submitting = ref(false)
const submitError = ref(null)
const confirmation = ref(null)
const bookings = ref(null)
// One key per set of slots, kept in sessionStorage: if a confirm times out and
// the mentee comes back, the API returns the original bookings instead of
// booking twice or saying "taken".
const idempotencyKey = ref('')

const hourly = computed(() => profile.value?.hourly_price_cents ?? null)
const price = computed(() => bookingPrice(hourly.value, profile.value?.currency, selection.value?.slots ?? []))
const priceCents = computed(() => price.value.cents)
const priceText = computed(() => price.value.text)
const bookedTotal = computed(() => {
  const list = bookings.value ?? []
  if (!list.length || new Set(list.map((b) => b.currency)).size !== 1) return ''
  const cents = list.reduce((sum, b) => sum + bookingTotalCents(b), 0)
  return cents === 0 ? 'Free' : formatPrice(cents, list[0].currency)
})

/** Back to the mentor's profile with fresh choices. */
function backToChoices(unavailable) {
  return router.replace({
    name: 'profile-public',
    params: { id: mentorId.value },
    query: unavailable ? { unavailable: '1' } : {},
  })
}

// Read pages until every wanted slot is found or the last page is reached,
// so a slot far down a long list is never reported as gone by mistake.
async function loadOpenSlots(ids) {
  const found = []
  for (let page = 1; ; page++) {
    const body = await listMentorSlots(mentorId.value, { page })
    found.push(...(body?.data ?? []))
    const last = body?.meta?.last_page ?? 1
    if (ids.every((id) => found.some((slot) => slot.id === id)) || page >= last) return found
  }
}

async function load() {
  loading.value = true
  loadError.value = null
  profile.value = null
  selection.value = null
  bookings.value = null
  submitError.value = null
  try {
    if (!wantedIds.value.length) return backToChoices(false)
    profile.value = unwrap(await api.get(`/api/users/${mentorId.value}/profile`))
    if (profile.value.role !== 'mentor') return backToChoices(false)
    idempotencyKey.value = bookingKeyFor(mentorId.value, wantedIds.value)
    const open = await loadOpenSlots(wantedIds.value)
    const chosen = wantedIds.value.map((id) => open.find((slot) => slot.id === id))
    if (chosen.some((slot) => !slot)) return backToChoices(true)
    selection.value = checkSelection(chosen)
  } catch (err) {
    if (err.status === 404) return backToChoices(true)
    loadError.value = err
  } finally {
    loading.value = false
  }
}

async function confirm() {
  if (submitting.value || bookings.value || !selection.value?.ok) return
  submitting.value = true
  submitError.value = null
  try {
    bookings.value = await createBookings(
      selection.value.slots.map((slot) => slot.id),
      idempotencyKey.value,
    )
    forgetBookingKey(mentorId.value, wantedIds.value)
    // Move focus to the confirmation so screen readers announce it.
    await nextTick()
    confirmation.value?.focus()
  } catch (err) {
    // 404/409: someone else got the time (or it started). Go back to the choices.
    if (err.status === 409 || err.status === 404) {
      forgetBookingKey(mentorId.value, wantedIds.value)
      await backToChoices(true)
      return
    }
    submitError.value = err
  } finally {
    submitting.value = false
  }
}

// Run on arrival and whenever the chosen slots or the mentor change (history,
// edited URL): the component is reused, so the data and the key must follow.
watch(() => [route.params.id, route.query.slots], load, { immediate: true })
</script>

<template>
  <section class="stack">
    <LoadingState v-if="loading" label="Checking that the times are still free…" />
    <template v-else-if="loadError">
      <h1>Book a session</h1>
      <ErrorState title="We could not prepare your booking" :error="loadError" @retry="load" />
    </template>

    <template v-else-if="bookings">
      <h1>Your session is booked</h1>
      <div ref="confirmation" class="alert alert--success" role="status" tabindex="-1">
        <p class="state__title">Booking confirmed with {{ profile.name }}.</p>
        <p v-if="bookedTotal">Price: {{ bookedTotal }}. No payment is taken in the app.</p>
      </div>
      <section class="card stack" aria-labelledby="booked-title">
        <h2 id="booked-title">What you booked</h2>
        <ul class="summary-list-plain">
          <li v-for="booking in bookings" :key="booking.id">
            <LocalDateTime :value="booking.starts_at" :end="booking.ends_at" />
            <span class="muted"> · {{ formatMinutes(booking.duration_minutes) }} · </span>
            <strong>{{ bookingTotalCents(booking) === 0 ? 'Free' : formatPrice(bookingTotalCents(booking), booking.currency) }}</strong>
          </li>
        </ul>
        <p class="muted">Times are in your time zone, {{ timeZoneLabel(auth.timeZone) }}.</p>
      </section>
      <p class="actions">
        <RouterLink class="btn btn--primary" :to="{ name: 'sessions' }">View my sessions</RouterLink>
        <RouterLink class="btn" :to="{ name: 'mentors' }">Find more mentors</RouterLink>
      </p>
    </template>

    <template v-else-if="selection && !selection.ok">
      <h1>Review your booking</h1>
      <EmptyState title="These times cannot be booked together" :message="selection.message">
        <RouterLink class="btn" :to="{ name: 'profile-public', params: { id: mentorId } }">Choose times again</RouterLink>
      </EmptyState>
    </template>

    <template v-else-if="selection && profile">
      <h1>Review your booking</h1>
      <p class="lead">Check the details, then confirm. Nothing is booked until you confirm.</p>

      <p v-if="submitError" class="alert alert--error" role="alert">{{ submitError.message }}</p>

      <section class="card stack" aria-labelledby="review-title">
        <h2 id="review-title">Session details</h2>
        <dl class="summary-list">
          <div>
            <dt>Mentor</dt>
            <dd>
              <RouterLink :to="{ name: 'profile-public', params: { id: mentorId } }">{{ profile.name }}</RouterLink>
            </dd>
          </div>
          <div>
            <dt>{{ selection.slots.length === 1 ? 'Date and time' : 'Dates and times' }}</dt>
            <dd>
              <ul class="summary-list-plain">
                <li v-for="slot in selection.slots" :key="slot.id">
                  <LocalDateTime :value="slot.starts_at" :end="slot.ends_at" />
                </li>
              </ul>
              <span class="muted">In your time zone, {{ timeZoneLabel(auth.timeZone) }}.</span>
            </dd>
          </div>
          <div>
            <dt>Length</dt>
            <dd>
              {{ formatMinutes(selection.totalMinutes) }}
              <span v-if="selection.slots.length > 1" class="muted">
                ({{ selection.slots.length }} bookings, one per time)
              </span>
            </dd>
          </div>
          <div>
            <dt>Price</dt>
            <dd>
              <template v-if="priceText">
                <strong>{{ priceText }}</strong>
                <span v-if="priceCents" class="muted">
                  ({{ formatPrice(hourly, profile.currency) }} per hour)
                </span>
              </template>
              <template v-else>Not set</template>
              <br />
              <span class="muted">
                The price is fixed when you confirm and shown again on the confirmation. No payment is taken in the app.
              </span>
            </dd>
          </div>
        </dl>
      </section>

      <p class="actions">
        <button type="button" class="btn btn--primary" :disabled="submitting" @click="confirm">
          {{ submitting ? 'Booking…' : 'Confirm booking' }}
        </button>
        <RouterLink class="btn" :to="{ name: 'profile-public', params: { id: mentorId } }">Choose other times</RouterLink>
      </p>
    </template>
  </section>
</template>

<style scoped>
.summary-list-plain {
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 0.25rem;
}
</style>
