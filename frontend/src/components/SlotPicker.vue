<script setup>
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { listMentorSlots } from '../api/mentors'
import { useAsync } from '../composables/useAsync'
import { useAuthStore } from '../stores/auth'
import { bookingPrice, checkSelection } from '../utils/booking'
import { formatMinutes } from '../config/slotRules'
import { timeZoneLabel } from '../utils/datetime'
import EmptyState from './EmptyState.vue'
import ErrorState from './ErrorState.vue'
import LoadingState from './LoadingState.vue'
import LocalDateTime from './LocalDateTime.vue'

// A mentor's open slots (GET /api/mentors/{id}/slots) in the viewer's time
// zone. Mentees tick one slot, or several back-to-back slots (up to the
// booking limit), and go on to the review step. Everyone else sees the times
// read-only, with a clear next step.
const props = defineProps({
  /** Public mentor profile ({user_id, name, timezone, hourly_price_cents, currency}). */
  profile: { type: Object, required: true },
})

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const slots = ref([])
const meta = ref(null)
const selected = ref([])
const loadingMore = ref(false)
const moreError = ref(null)

const { loading, error, run } = useAsync(
  async () => {
    const body = await listMentorSlots(props.profile.user_id)
    slots.value = body?.data ?? []
    meta.value = body?.meta ?? null
    selected.value = []
    return body
  },
  { immediate: false },
)

watch(() => props.profile.user_id, () => run(), { immediate: true })

const isOwner = computed(() => auth.user?.id === props.profile.user_id)
const canBook = computed(() => auth.isMentee)
const hasMore = computed(() => meta.value != null && meta.value.current_page < meta.value.last_page)
// Show the "no longer available" notice once, then take the flag out of the
// URL so a reload does not repeat it.
const unavailableNotice = ref(route.query.unavailable === '1')
if (unavailableNotice.value) {
  const { unavailable, ...rest } = route.query
  router.replace({ name: route.name, params: route.params, query: rest, hash: route.hash })
}

const check = computed(() => checkSelection(slots.value.filter((slot) => selected.value.includes(slot.id))))
const priceText = computed(() => bookingPrice(check.value.slots).text)

async function loadMore() {
  loadingMore.value = true
  moreError.value = null
  try {
    const body = await listMentorSlots(props.profile.user_id, { page: meta.value.current_page + 1 })
    slots.value = [...slots.value, ...(body?.data ?? [])]
    meta.value = body?.meta ?? meta.value
  } catch (err) {
    moreError.value = err
  } finally {
    loadingMore.value = false
  }
}

function review() {
  if (!check.value.ok) return
  router.push({
    name: 'book',
    params: { id: props.profile.user_id },
    query: { slots: check.value.slots.map((slot) => slot.id).join(',') },
  })
}
</script>

<template>
  <section class="card stack" aria-labelledby="slots-title">
    <h2 id="slots-title">Open slots</h2>
    <p class="muted">
      Times are in your time zone, {{ timeZoneLabel(auth.timeZone) }}.
      <template v-if="profile.timezone && profile.timezone !== auth.timeZone">
        {{ profile.name }} is in {{ timeZoneLabel(profile.timezone) }}.
      </template>
    </p>

    <p v-if="unavailableNotice" class="alert alert--warning" role="status">
      That time is no longer available. Here are the times that are still open.
    </p>

    <LoadingState v-if="loading && !slots.length" label="Loading free times…" />
    <ErrorState v-else-if="error" title="We could not load the free times" :error="error" @retry="run" />

    <EmptyState
      v-else-if="!slots.length"
      :title="isOwner ? 'You have no open slots' : 'No open slots right now'"
      :message="
        isOwner
          ? 'Publish free time in your agenda so mentees can book you.'
          : 'This mentor has no free time published at the moment. Check back later or look at other mentors.'
      "
    >
      <RouterLink v-if="isOwner" class="btn" :to="{ name: 'agenda' }">Open my agenda</RouterLink>
      <RouterLink v-else class="btn" :to="{ name: 'mentors' }">Find other mentors</RouterLink>
    </EmptyState>

    <template v-else>
      <p v-if="canBook" id="slot-help" class="muted">
        Tick a time to book it. You can tick several times that follow each other, up to 3 hours.
      </p>
      <div
        :role="canBook ? 'group' : undefined"
        :aria-label="canBook ? 'Times you can book' : undefined"
        :aria-describedby="canBook ? 'slot-help' : undefined"
      >
        <ul class="slot-list">
          <li v-for="slot in slots" :key="slot.id">
            <label v-if="canBook" class="checkbox slot-choice">
              <input v-model="selected" type="checkbox" :value="slot.id" />
              <span>
                <LocalDateTime :value="slot.starts_at" :end="slot.ends_at" />
                <span class="muted"> · {{ formatMinutes(slot.duration_minutes) }}</span>
              </span>
            </label>
            <template v-else>
              <LocalDateTime :value="slot.starts_at" :end="slot.ends_at" />
              <span v-if="slot.duration_minutes" class="muted"> · {{ formatMinutes(slot.duration_minutes) }}</span>
            </template>
          </li>
        </ul>
      </div>

      <ErrorState v-if="moreError" title="We could not load more times" :error="moreError" @retry="loadMore" />
      <p v-if="hasMore">
        <button type="button" class="btn" :disabled="loadingMore" @click="loadMore">
          {{ loadingMore ? 'Loading…' : 'Show more times' }}
        </button>
      </p>

      <div v-if="canBook" class="booking-bar stack">
        <div aria-live="polite">
          <p v-if="!selected.length" class="muted">Nothing chosen yet.</p>
          <p v-else-if="!check.ok" class="alert alert--warning">{{ check.message }}</p>
          <p v-else>
            <strong>{{ formatMinutes(check.totalMinutes) }}</strong>
            <template v-if="priceText"> · <strong>{{ priceText }}</strong></template>
          </p>
        </div>
        <p>
          <button type="button" class="btn btn--primary" :disabled="!check.ok" @click="review">
            Review booking
          </button>
        </p>
      </div>
      <p v-else-if="isOwner" class="muted">These are the times mentees can book.</p>
      <p v-else-if="!auth.isAuthenticated">
        <RouterLink class="btn btn--primary" :to="{ name: 'login', query: { redirect: route.fullPath } }">
          Log in to book a time
        </RouterLink>
        <span class="muted"> or <RouterLink :to="{ name: 'register', query: { redirect: route.fullPath } }">create an account</RouterLink>.</span>
      </p>
      <p v-else class="muted">Only mentees can book a time.</p>
    </template>
  </section>
</template>

<style scoped>
.slot-list {
  display: grid;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.slot-choice {
  display: flex;
  gap: 0.5rem;
  align-items: flex-start;
}
</style>
