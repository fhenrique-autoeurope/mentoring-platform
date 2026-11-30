<script setup>
import { RouterLink } from 'vue-router'
import { useAuthStore } from '../stores/auth'

const auth = useAuthStore()
</script>

<template>
  <section class="stack">
    <h1>Find a mentor, or share what you know</h1>
    <p class="lead">
      Mentors publish free time slots with an hourly price. Mentees search and book a slot.
      Prices are shown for information only: no payment is taken in the app.
    </p>

    <div v-if="auth.isAuthenticated" class="card stack">
      <h2>Welcome back, {{ auth.user.name }}</h2>
      <p>You are signed in as a {{ auth.role }}.</p>
      <p class="actions">
        <RouterLink class="btn btn--primary" :to="{ name: 'welcome' }">See my next steps</RouterLink>
        <RouterLink class="btn" :to="{ name: 'profile-edit' }">Go to my profile</RouterLink>
      </p>
    </div>
    <div v-else class="actions">
      <RouterLink class="btn btn--primary" :to="{ name: 'register' }">Create an account</RouterLink>
      <RouterLink class="btn" :to="{ name: 'login' }">Log in</RouterLink>
    </div>
  </section>
</template>
