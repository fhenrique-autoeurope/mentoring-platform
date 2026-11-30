<script setup>
import { computed } from 'vue'

// A failed load or action. The wording says the request failed (not "no
// data"). A "Try again" button appears when the parent listens to @retry.
const props = defineProps({
  error: { type: [Object, String], default: null },
  title: { type: String, default: 'Something went wrong' },
  // Declared as a prop so the button only shows when a @retry listener exists.
  onRetry: { type: Function, default: null },
})

const message = computed(() => {
  if (!props.error) return ''
  if (typeof props.error === 'string') return props.error
  return props.error.message || 'The request failed. Please try again.'
})
</script>

<template>
  <div class="state state--error" role="alert">
    <p class="state__title">{{ title }}</p>
    <p v-if="message">{{ message }}</p>
    <div v-if="onRetry || $slots.default" class="state__actions">
      <button v-if="onRetry" type="button" class="btn" @click="onRetry()">Try again</button>
      <slot />
    </div>
  </div>
</template>
