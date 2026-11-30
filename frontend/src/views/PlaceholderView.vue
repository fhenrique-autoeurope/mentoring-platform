<script setup>
import { RouterLink, useRoute } from 'vue-router'

// Temporary screen for routes whose UI lands in a later card.
const route = useRoute()
</script>

<template>
  <section class="stack">
    <h1>{{ route.meta.title }}</h1>
    <p>This screen is not built yet (Trello card {{ route.meta.card }}).</p>
    <p><RouterLink :to="{ name: 'home' }">Back to home</RouterLink></p>
  </section>
</template>
