<script setup>
import { RouterLink } from 'vue-router'
import { useAuthStore } from '../stores/auth'

// Public landing page. Plain explanation, no promises beyond the MVP: no
// reviews, notifications, payments or video links.
const auth = useAuthStore()
</script>

<template>
  <div class="landing stack">
    <section class="hero stack" aria-labelledby="hero-title">
      <h1 id="hero-title">Find a mentor, or share what you know</h1>
      <p class="lead">
        A marketplace where developers book time with experienced mentors. Mentors publish their free times; mentees
        search, compare and book one.
      </p>

      <div v-if="auth.isAuthenticated" class="card stack">
        <h2>Welcome back, {{ auth.user.name }}</h2>
        <p>You are signed in as a {{ auth.role }}.</p>
        <p class="actions">
          <RouterLink class="btn btn--primary" :to="{ name: 'welcome' }">See my next steps</RouterLink>
          <RouterLink class="btn" :to="{ name: 'profile-edit' }">Go to my profile</RouterLink>
          <RouterLink v-if="auth.isMentee" class="btn" :to="{ name: 'mentors' }">Find mentors</RouterLink>
        </p>
      </div>
      <div v-else class="actions">
        <RouterLink class="btn btn--primary" :to="{ name: 'mentors' }">Find a mentor</RouterLink>
        <RouterLink class="btn" :to="{ name: 'register' }">Create an account</RouterLink>
        <RouterLink class="btn btn--link" :to="{ name: 'login' }">Log in</RouterLink>
      </div>
    </section>

    <section class="stack" aria-labelledby="paths-title">
      <h2 id="paths-title">Two ways to join</h2>
      <div class="paths">
        <article class="card stack" aria-labelledby="mentee-title">
          <h3 id="mentee-title">I want a mentor</h3>
          <ul class="points">
            <li>Search mentors by skill and price, and by the days you are free.</li>
            <li>Read their profile, see their free times in your own time zone and the price up front.</li>
            <li>Book one time, or several that follow each other, in a few steps.</li>
          </ul>
          <p v-if="!auth.isAuthenticated">
            <RouterLink class="btn btn--primary" :to="{ name: 'register' }">Sign up as a mentee</RouterLink>
          </p>
        </article>

        <article class="card stack" aria-labelledby="mentor-title">
          <h3 id="mentor-title">I want to mentor</h3>
          <ul class="points">
            <li>Write a profile with your skills, experience and an hourly price.</li>
            <li>Publish the free times that suit you in your own agenda.</li>
            <li>See who booked you in one place, and cancel when something comes up.</li>
          </ul>
          <p v-if="!auth.isAuthenticated">
            <RouterLink class="btn btn--primary" :to="{ name: 'register' }">Sign up as a mentor</RouterLink>
          </p>
        </article>
      </div>
      <p v-if="!auth.isAuthenticated" class="muted">
        You choose mentor or mentee when you sign up, and it cannot be changed later. Already have an account?
        <RouterLink :to="{ name: 'login' }">Log in</RouterLink>.
      </p>
    </section>

    <section class="stack" aria-labelledby="how-title">
      <h2 id="how-title">How it works</h2>
      <ol class="how">
        <li class="card stack">
          <h3><span class="muted">1.</span> Mentors publish free times</h3>
          <p>Each time slot is a block of free time, from 15 minutes up to 12 hours, shown with the hourly price.</p>
        </li>
        <li class="card stack">
          <h3><span class="muted">2.</span> Mentees search and compare</h3>
          <p>
            Anyone can browse mentors and their open times. You need an account to book, and times are always shown in
            your own time zone.
          </p>
        </li>
        <li class="card stack">
          <h3><span class="muted">3.</span> Review, then book</h3>
          <p>
            Before anything is booked you see the mentor, the date and time, the length and the price, and confirm.
            Up to 3 hours in a row can be booked, as back-to-back times.
          </p>
        </li>
        <li class="card stack">
          <h3><span class="muted">4.</span> Keep track of your sessions</h3>
          <p>
            Both sides see their sessions in one list. A session can be cancelled by either side up to 24 hours before
            it starts.
          </p>
        </li>
      </ol>
    </section>

    <section class="stack" aria-labelledby="prices-title">
      <h2 id="prices-title">About prices</h2>
      <p class="alert alert--warning">
        <strong>No payment is taken in the app.</strong> The price you see is shown for information, so you know what a
        session is worth. How and whether you pay is between you and your mentor.
      </p>
      <p class="muted">
        This is an early version. It does not include reviews, notifications, payments or video calls.
      </p>
    </section>

    <section v-if="!auth.isAuthenticated" class="card stack cta" aria-labelledby="cta-title">
      <h2 id="cta-title">Ready to start?</h2>
      <p class="actions">
        <RouterLink class="btn btn--primary" :to="{ name: 'register' }">Create an account</RouterLink>
        <RouterLink class="btn" :to="{ name: 'mentors' }">Browse mentors first</RouterLink>
        <RouterLink class="btn btn--link" :to="{ name: 'login' }">Log in</RouterLink>
      </p>
    </section>
  </div>
</template>

<style scoped>
.landing {
  gap: 2.5rem;
}

.paths {
  display: grid;
  gap: 1rem;
  grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
}

.points {
  margin: 0;
  padding-left: 1.25rem;
  display: grid;
  gap: 0.5rem;
}

.how {
  display: grid;
  gap: 1rem;
  margin: 0;
  padding: 0;
  list-style: none;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
}

.cta {
  text-align: center;
}

.cta .actions {
  justify-content: center;
}
</style>
