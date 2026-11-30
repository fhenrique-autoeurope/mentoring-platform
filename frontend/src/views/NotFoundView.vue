<script setup>
import { RouterLink } from 'vue-router'
</script>

<template>
  <section class="stack">
    <h1>Page not found</h1>
    <p>The page you opened does not exist or has moved.</p>
    <p><RouterLink class="btn" :to="{ name: 'home' }">Go to home</RouterLink></p>
  </section>
</template>
