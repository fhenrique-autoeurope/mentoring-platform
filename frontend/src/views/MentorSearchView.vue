<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { searchMentors } from '../api/mentors'
import AvatarImage from '../components/AvatarImage.vue'
import EmptyState from '../components/EmptyState.vue'
import ErrorState from '../components/ErrorState.vue'
import FormField from '../components/FormField.vue'
import LoadingState from '../components/LoadingState.vue'
import LocalDateTime from '../components/LocalDateTime.vue'
import { useAsync } from '../composables/useAsync'
import { useAuthStore } from '../stores/auth'
import { buildSearchParams, EMPTY_FILTERS, filtersFromQuery, filtersToQuery } from '../utils/booking'
import { timeZoneLabel } from '../utils/datetime'
import { formatPrice } from '../utils/money'
import { experienceLabel } from '../utils/profile'

// Mentor discovery: GET /api/mentors (public). The filters live in the URL
// (?skill=&min=&max=&from=&to=&page=) so results survive reload, back and share.
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const form = reactive({ ...EMPTY_FILTERS })
const formErrors = ref({})

const { data: result, loading, error, run } = useAsync(
  async () => {
    const { filters, page } = filtersFromQuery(route.query)
    const { params, errors } = buildSearchParams(filters, { timeZone: auth.timeZone, page })
    formErrors.value = errors
    if (Object.keys(errors).length) return null
    return searchMentors(params)
  },
  { immediate: false },
)

watch(
  () => route.query,
  () => {
    Object.assign(form, EMPTY_FILTERS, filtersFromQuery(route.query).filters)
    run()
  },
  { immediate: true },
)

const page = computed(() => filtersFromQuery(route.query).page)
const mentors = computed(() => result.value?.data ?? [])
const meta = computed(() => result.value?.meta ?? null)
const hasFilters = computed(() => Object.keys(filtersToQuery(filtersFromQuery(route.query).filters)).length > 0)
const nothingAvailable = computed(() => result.value && result.value.available_mentors_total === 0)
const resultText = computed(() => {
  if (!result.value) return ''
  const total = meta.value?.total ?? mentors.value.length
  return total === 1 ? '1 mentor found' : `${total} mentors found`
})

function submit() {
  const { errors } = buildSearchParams(form, { timeZone: auth.timeZone })
  formErrors.value = errors
  if (Object.keys(errors).length) return
  router.push({ name: 'mentors', query: filtersToQuery(form) })
}

function clearFilters() {
  router.push({ name: 'mentors' })
}

function goToPage(target) {
  router.push({ name: 'mentors', query: filtersToQuery(filtersFromQuery(route.query).filters, target) })
}
</script>

<template>
  <section class="stack">
    <h1>Find a mentor</h1>
    <p class="lead">
      Compare mentors, look at their free times and book one. Times are shown in
      {{ timeZoneLabel(auth.timeZone) }}.
    </p>

    <form class="card form" novalidate aria-label="Search mentors" @submit.prevent="submit">
      <FormField
        id="skill"
        label="Skills"
        hint="Separate with commas, up to 5. A mentor must have all of them, for example vue, laravel."
        :error="formErrors.skill"
        v-slot="{ attrs }"
      >
        <input v-bind="attrs" v-model="form.skill" type="text" autocomplete="off" />
      </FormField>
      <div class="filter-row">
        <FormField id="min" label="Lowest hourly price" :error="formErrors.min" v-slot="{ attrs }">
          <input v-bind="attrs" v-model="form.min" type="text" inputmode="decimal" autocomplete="off" />
        </FormField>
        <FormField id="max" label="Highest hourly price" :error="formErrors.max" v-slot="{ attrs }">
          <input v-bind="attrs" v-model="form.max" type="text" inputmode="decimal" autocomplete="off" />
        </FormField>
      </div>
      <div class="filter-row">
        <FormField id="from" label="Free from" :error="formErrors.from" v-slot="{ attrs }">
          <input v-bind="attrs" v-model="form.from" type="date" />
        </FormField>
        <FormField id="to" label="Free until (including this day)" :error="formErrors.to" v-slot="{ attrs }">
          <input v-bind="attrs" v-model="form.to" type="date" />
        </FormField>
      </div>
      <p class="actions">
        <button type="submit" class="btn btn--primary" :disabled="loading">Search</button>
        <button v-if="hasFilters" type="button" class="btn" @click="clearFilters">Clear filters</button>
      </p>
    </form>

    <LoadingState v-if="loading && !result" label="Searching mentors…" />
    <ErrorState v-else-if="error" title="We could not search mentors" :error="error" @retry="run" />

    <template v-else-if="result">
      <p class="muted" role="status">{{ loading ? 'Updating results…' : resultText }}</p>

      <EmptyState
        v-if="!mentors.length"
        :title="nothingAvailable ? 'No mentors are available yet' : 'No mentor matches these filters'"
        :message="
          nothingAvailable
            ? 'Mentors appear here once they set a price and publish free times. Please check back soon.'
            : 'Try fewer skills, a wider price range or more days.'
        "
      >
        <button v-if="hasFilters" type="button" class="btn" @click="clearFilters">Clear filters</button>
      </EmptyState>

      <ul v-else class="mentor-list" :class="{ 'mentor-list--busy': loading }" :aria-busy="loading" aria-label="Mentors">
        <li v-for="mentor in mentors" :key="mentor.user_id" class="card mentor">
          <AvatarImage :src="mentor.avatar_url" :name="mentor.name" :size="64" />
          <div class="stack mentor__body">
            <h2>
              <RouterLink :to="{ name: 'profile-public', params: { id: mentor.user_id } }">{{ mentor.name }}</RouterLink>
            </h2>
            <p class="muted">
              <span v-if="mentor.experience_level">{{ experienceLabel(mentor.experience_level) }} · </span>
              <strong>{{ mentor.hourly_price_cents === 0 ? 'Free' : formatPrice(mentor.hourly_price_cents, mentor.currency) }}</strong>
              <template v-if="mentor.hourly_price_cents !== 0"> per hour</template>
            </p>
            <p v-if="mentor.bio_excerpt">{{ mentor.bio_excerpt }}</p>
            <ul v-if="mentor.skills?.length" class="chips" aria-label="Skills">
              <li v-for="skill in mentor.skills" :key="skill" class="chip">{{ skill }}</li>
            </ul>
            <p>
              Next free time:
              <LocalDateTime :value="mentor.next_slot_at" />
              <span class="muted"> · {{ mentor.matching_slots_count }} free {{ mentor.matching_slots_count === 1 ? 'time' : 'times' }}</span>
            </p>
            <p>
              <RouterLink class="btn" :to="{ name: 'profile-public', params: { id: mentor.user_id } }">
                See profile and times<span class="visually-hidden"> of {{ mentor.name }}</span>
              </RouterLink>
            </p>
          </div>
        </li>
      </ul>

      <nav v-if="meta && meta.last_page > 1" class="actions" aria-label="Pages of results">
        <button type="button" class="btn" :disabled="page <= 1" @click="goToPage(page - 1)">Previous</button>
        <span>Page {{ meta.current_page }} of {{ meta.last_page }}</span>
        <button type="button" class="btn" :disabled="page >= meta.last_page" @click="goToPage(page + 1)">Next</button>
      </nav>
    </template>
  </section>
</template>

<style scoped>
.filter-row {
  display: grid;
  gap: 1rem;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
}

.mentor-list {
  display: grid;
  gap: 1rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.mentor-list--busy {
  opacity: 0.55;
}

.mentor {
  display: flex;
  gap: 1rem;
  align-items: flex-start;
}

.mentor__body {
  min-width: 0;
  flex: 1;
}
</style>
