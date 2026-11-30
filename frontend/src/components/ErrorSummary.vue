<script setup>
import { nextTick, ref } from 'vue'

// Error list shown above a form after a failed submit. Call `focus()` (via a
// template ref) so screen readers announce it; each item links to its field.
defineProps({
  /** [{field, message}] */
  items: { type: Array, default: () => [] },
  /** Message not tied to a field. */
  general: { type: String, default: '' },
  title: { type: String, default: 'There is a problem' },
})

const root = ref(null)

async function focus() {
  await nextTick()
  root.value?.focus()
}

function goTo(field) {
  const el = document.getElementById(field)
  if (el) {
    el.focus()
    el.scrollIntoView?.({ block: 'center' })
  }
}

defineExpose({ focus })
</script>

<template>
  <div
    v-if="items.length || general"
    ref="root"
    class="alert alert--error error-summary"
    role="alert"
    tabindex="-1"
    aria-labelledby="error-summary-title"
  >
    <p id="error-summary-title" class="state__title">{{ title }}</p>
    <p v-if="general">{{ general }}</p>
    <ul v-if="items.length">
      <li v-for="item in items" :key="item.field">
        <a :href="`#${item.field}`" @click.prevent="goTo(item.field)">{{ item.message }}</a>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.error-summary ul {
  margin: 0.5rem 0 0;
  padding-left: 1.25rem;
}

.error-summary a {
  color: inherit;
}
</style>
