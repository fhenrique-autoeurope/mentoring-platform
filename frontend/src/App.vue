<script setup>
import { RouterView } from 'vue-router'
import AppLayout from './layouts/AppLayout.vue'
import LoadingState from './components/LoadingState.vue'
import { useAuthStore } from './stores/auth'

const auth = useAuthStore()
</script>

<template>
  <AppLayout>
    <RouterView v-if="auth.initialized" />
    <LoadingState v-else />
  </AppLayout>
</template>
