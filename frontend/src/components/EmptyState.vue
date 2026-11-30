<script setup>
// Nothing to show yet (not an error). Always offer a next step in the slot.
defineProps({
  title: { type: String, required: true },
  message: { type: String, default: '' },
})
</script>

<template>
  <div class="state state--empty">
    <p class="state__title">{{ title }}</p>
    <p v-if="message">{{ message }}</p>
    <div v-if="$slots.default" class="state__actions">
      <slot />
    </div>
  </div>
</template>
