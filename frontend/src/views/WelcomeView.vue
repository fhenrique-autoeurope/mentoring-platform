<script setup>
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { api, unwrap } from '../api/client'
import { hasOpenFutureSlots } from '../api/slots'
import ErrorState from '../components/ErrorState.vue'
import LoadingState from '../components/LoadingState.vue'
import { useAsync } from '../composables/useAsync'
import { useAuthStore } from '../stores/auth'
import { buildChecklist } from '../utils/onboarding'

// First-run page and "finish setting up" checklist. Every step can be skipped
// and done later: progress is read from the saved profile (and, for mentors,
// the agenda), so it is the same whenever the owner comes back.
const auth = useAuthStore()

const { data: state, loading, error, run } = useAsync(async () => {
  const [profile, hasSlots] = await Promise.all([
    api.get('/api/profile').then(unwrap),
    auth.isMentor ? hasOpenFutureSlots() : Promise.resolve(false),
  ])
  return { missing: profile?.missing_fields ?? [], hasSlots }
})

const checklist = computed(() =>
  state.value ? buildChecklist({ role: auth.role, missing: state.value.missing, hasSlots: state.value.hasSlots }) : null,
)
const profileLink = computed(() => ({ name: 'profile-public', params: { id: auth.user?.id } }))
</script>

<template>
  <section class="stack">
    <h1>Welcome, {{ auth.user?.name }}</h1>
    <p class="lead">
      Your {{ auth.role }} account is ready. Here is what to do next. You can stop at any point and come back later:
      everything you save is kept, and your progress is shown here.
    </p>

    <LoadingState v-if="loading && !state" label="Checking your progress…" />

    <template v-else-if="error && !state">
      <ErrorState title="We could not load your progress" :error="error" @retry="run" />
      <p class="muted">You can still go on without it:</p>
      <p class="actions">
        <RouterLink class="btn" :to="{ name: 'profile-edit' }">Edit my profile</RouterLink>
        <RouterLink class="btn" :to="{ name: auth.isMentor ? 'agenda' : 'mentors' }">
          {{ auth.isMentor ? 'Open my agenda' : 'Find mentors' }}
        </RouterLink>
      </p>
    </template>

    <template v-else-if="checklist">
      <section class="card stack" aria-labelledby="progress-title">
        <h2 id="progress-title">Your progress</h2>
        <p>
          <progress
            :value="checklist.done"
            :max="checklist.total"
            aria-labelledby="progress-title"
            :aria-valuetext="`${checklist.done} of ${checklist.total} steps done`"
          ></progress>
        </p>
        <p role="status">
          <strong>{{ checklist.done }} of {{ checklist.total }}</strong>
          {{ checklist.total === 1 ? 'step' : 'steps' }} done
        </p>
      </section>

      <div v-if="checklist.complete" class="alert alert--success stack" role="status">
        <p class="state__title">You are all set up.</p>
        <p v-if="auth.isMentor">
          Mentees can now find you. Nothing is booked yet: when a mentee books one of your times, the session appears
          in My sessions.
        </p>
        <p v-else>
          Your profile is ready. Nothing is booked yet: find a mentor and pick a free time to book your first session.
        </p>
        <p class="actions">
          <RouterLink v-if="auth.isMentor" class="btn btn--primary" :to="profileLink">See my public profile</RouterLink>
          <RouterLink v-if="auth.isMentor" class="btn" :to="{ name: 'agenda' }">Open my agenda</RouterLink>
          <RouterLink v-else class="btn btn--primary" :to="{ name: 'mentors' }">Find mentors</RouterLink>
        </p>
      </div>

      <ol class="steps" aria-label="Steps">
        <li v-for="(item, index) in checklist.steps" :key="item.key" class="card stack">
          <h2>
            <span class="muted">Step {{ index + 1 }}.</span>
            {{ item.title }}
            <span v-if="item.counted" class="badge">{{ item.done ? 'Done' : 'To do' }}</span>
            <span v-else class="badge">Next</span>
          </h2>
          <p>{{ item.text }}</p>
          <p v-if="!item.done && item.todo.length" class="muted">Still to add: {{ item.todo.join(', ') }}.</p>
          <p>
            <RouterLink
              class="btn"
              :class="{ 'btn--primary': !item.done && index === checklist.steps.findIndex((s) => !s.done) }"
              :to="item.to"
            >
              {{ item.action }}<span class="visually-hidden"> ({{ item.title }})</span>
            </RouterLink>
          </p>
        </li>
      </ol>

      <p v-if="checklist.optionalMissing.length" class="muted">
        Optional, skip if you like: {{ checklist.optionalMissing.join(' and ').toLowerCase() }} can be added later in
        <RouterLink :to="{ name: 'profile-edit' }">your profile</RouterLink>.
      </p>
    </template>

    <p><RouterLink :to="{ name: 'home' }">Skip for now</RouterLink></p>
  </section>
</template>

<style scoped>
.steps {
  display: grid;
  gap: 1rem;
  list-style: none;
  margin: 0;
  padding: 0;
}

progress {
  width: 100%;
  max-width: 24rem;
}
</style>
