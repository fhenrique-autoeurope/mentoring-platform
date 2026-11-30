<script setup>
import { computed, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import AvatarImage from '../components/AvatarImage.vue'
import EmptyState from '../components/EmptyState.vue'
import ErrorState from '../components/ErrorState.vue'
import LoadingState from '../components/LoadingState.vue'
import LocalDateTime from '../components/LocalDateTime.vue'
import { api, unwrap } from '../api/client'
import { useAsync } from '../composables/useAsync'
import { useAuthStore } from '../stores/auth'
import { formatPrice } from '../utils/money'
import { FIELD_LABELS, experienceLabel, isHttpUrl, missingFields } from '../utils/profile'
import { timeZoneLabel } from '../utils/datetime'

// Public profile: GET /api/users/{id}/profile. Mentor profiles are public;
// mentee profiles need a signed-in viewer (guests get 404).
const route = useRoute()
const auth = useAuthStore()

const { data: profile, loading, error, run } = useAsync(
  () => api.get(`/api/users/${route.params.id}/profile`).then(unwrap),
  { immediate: false },
)

watch(
  () => route.params.id,
  (id) => {
    if (id) run()
  },
  { immediate: true },
)

const isOwner = computed(() => auth.user != null && profile.value != null && auth.user.id === profile.value.user_id)
const isMentor = computed(() => profile.value?.role === 'mentor')
const price = computed(() =>
  isMentor.value ? formatPrice(profile.value.hourly_price_cents, profile.value.currency) : '',
)
const links = computed(() => (profile.value?.links ?? []).filter((link) => isHttpUrl(link.url)))
const slots = computed(() => profile.value?.upcoming_slots ?? [])
const ownerMissing = computed(() => (isOwner.value ? missingFields(profile.value) : []))
const notFound = computed(() => error.value?.status === 404)
</script>

<template>
  <section class="stack">
    <LoadingState v-if="loading && !profile" label="Loading profile…" />

    <template v-else-if="error && !profile">
      <h1>{{ notFound ? 'Profile not found' : 'Profile' }}</h1>
      <EmptyState
        v-if="notFound"
        title="We could not find this profile"
        :message="
          auth.isAuthenticated
            ? 'It may have been removed, or the link is wrong.'
            : 'It may have been removed, or the link is wrong. Some profiles are only visible after you log in.'
        "
      >
        <RouterLink v-if="!auth.isAuthenticated" class="btn" :to="{ name: 'login', query: { redirect: route.fullPath } }">
          Log in
        </RouterLink>
        <RouterLink class="btn" :to="{ name: 'mentors' }">Find mentors</RouterLink>
      </EmptyState>
      <ErrorState v-else title="We could not load this profile" :error="error" @retry="run" />
    </template>

    <template v-else-if="profile">
      <div
        v-if="isOwner"
        class="alert owner-note"
        :class="ownerMissing.length ? 'alert--warning' : 'alert--success'"
        role="status"
      >
        <p class="state__title">This is how others see your profile.</p>
        <p v-if="ownerMissing.length">
          Still missing: {{ ownerMissing.map((field) => FIELD_LABELS[field] ?? field).join(', ') }}.
        </p>
        <p><RouterLink :to="{ name: 'profile-edit' }">Edit my profile</RouterLink></p>
      </div>

      <header class="profile-head">
        <AvatarImage :src="profile.avatar_url" :name="profile.name" :size="96" />
        <div class="stack profile-head__text">
          <h1>{{ profile.name }}</h1>
          <p class="profile-meta">
            <span class="badge">{{ profile.role }}</span>
            <span v-if="profile.experience_level">{{ experienceLabel(profile.experience_level) }}</span>
          </p>
          <p v-if="isMentor && price" class="price">
            <strong>{{ price }}</strong> per hour
            <span class="muted">· shown for information, no payment is taken in the app</span>
          </p>
          <p v-else-if="isMentor" class="muted">Hourly price not set yet.</p>
        </div>
      </header>

      <section class="card stack" aria-labelledby="about-title">
        <h2 id="about-title">About</h2>
        <p v-if="profile.bio" class="bio">{{ profile.bio }}</p>
        <p v-else class="muted">{{ isOwner ? 'You have not written a bio yet.' : 'No bio yet.' }}</p>
      </section>

      <section class="card stack" aria-labelledby="skills-title">
        <h2 id="skills-title">Skills</h2>
        <ul v-if="profile.skills?.length" class="chips">
          <li v-for="skill in profile.skills" :key="skill" class="chip">{{ skill }}</li>
        </ul>
        <p v-else class="muted">No skills listed yet.</p>
      </section>

      <section v-if="links.length" class="card stack" aria-labelledby="links-title">
        <h2 id="links-title">Links</h2>
        <ul class="link-list">
          <li v-for="link in links" :key="link.url">
            <a :href="link.url" target="_blank" rel="noopener noreferrer nofollow">
              {{ link.label }}<span class="visually-hidden"> (opens in a new tab)</span>
            </a>
          </li>
        </ul>
      </section>

      <section v-if="isMentor" class="card stack" aria-labelledby="slots-title">
        <h2 id="slots-title">Open slots</h2>
        <p class="muted">
          Times are in your time zone, {{ timeZoneLabel(auth.timeZone) }}.
          <template v-if="profile.timezone && profile.timezone !== auth.timeZone">
            {{ profile.name }} is in {{ timeZoneLabel(profile.timezone) }}.
          </template>
        </p>
        <ul v-if="slots.length" class="slot-list">
          <li v-for="slot in slots" :key="slot.id">
            <LocalDateTime :value="slot.starts_at" :end="slot.ends_at" />
            <span v-if="slot.duration_minutes" class="muted"> · {{ slot.duration_minutes }} min</span>
          </li>
        </ul>
        <EmptyState
          v-else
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
      </section>
    </template>
  </section>
</template>

<style scoped>
.profile-head {
  display: flex;
  gap: 1.25rem;
  align-items: center;
}

.profile-head__text > * + * {
  margin-top: 0.5rem;
}

.profile-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  align-items: center;
}

.bio {
  white-space: pre-line;
  overflow-wrap: anywhere;
}

.link-list,
.slot-list {
  display: grid;
  gap: 0.5rem;
  margin: 0;
  padding-left: 1.25rem;
}

.owner-note a {
  color: inherit;
}
</style>
