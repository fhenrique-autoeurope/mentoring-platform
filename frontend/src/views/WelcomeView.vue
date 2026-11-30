<script setup>
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { useAuthStore } from '../stores/auth'

// First-run page after sign-up: the next steps for the user's role.
// Every step can be done later; nothing here is required to use the app.
const auth = useAuthStore()

const steps = computed(() =>
  auth.isMentor
    ? [
        {
          title: 'Complete your profile',
          text: 'Add a bio, your skills, experience level and your hourly price, so mentees can judge the fit.',
          to: { name: 'profile-edit' },
          action: 'Edit my profile',
        },
        {
          title: 'Publish your availability',
          text: 'Add free time slots to your agenda. Mentees can only book times you publish.',
          to: { name: 'agenda' },
          action: 'Open my agenda',
        },
      ]
    : [
        {
          title: 'Complete your profile',
          text: 'Tell mentors what you are working on: a short bio, your skills and your experience level.',
          to: { name: 'profile-edit' },
          action: 'Edit my profile',
        },
        {
          title: 'Find a mentor',
          text: 'Search mentors by skill and pick an open slot that fits your schedule.',
          to: { name: 'mentors' },
          action: 'Find mentors',
        },
      ],
)
</script>

<template>
  <section class="stack">
    <h1>Welcome, {{ auth.user?.name }}</h1>
    <p class="lead">
      Your {{ auth.role }} account is ready. Here is what to do next. You can stop at any point and come back later:
      everything you save is kept.
    </p>

    <ol class="steps">
      <li v-for="(item, index) in steps" :key="item.title" class="card stack">
        <h2>
          <span class="muted">Step {{ index + 1 }}.</span>
          {{ item.title }}
        </h2>
        <p>{{ item.text }}</p>
        <p>
          <RouterLink class="btn" :class="{ 'btn--primary': index === 0 }" :to="item.to">{{ item.action }}</RouterLink>
        </p>
      </li>
    </ol>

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
</style>
