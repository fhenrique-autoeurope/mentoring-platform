<script setup>
import { computed } from 'vue'

// Label + control + hint + error, wired for screen readers. The default slot
// receives `attrs` to spread on the control:
//   <FormField id="email" label="Email" :error="errors.email" v-slot="{ attrs }">
//     <input v-bind="attrs" v-model="email" type="email" />
//   </FormField>
const props = defineProps({
  id: { type: String, required: true },
  label: { type: String, required: true },
  hint: { type: String, default: '' },
  error: { type: String, default: '' },
  required: { type: Boolean, default: false },
})

const hintId = computed(() => `${props.id}-hint`)
const errorId = computed(() => `${props.id}-error`)

const attrs = computed(() => {
  const describedBy = [props.hint ? hintId.value : null, props.error ? errorId.value : null]
    .filter(Boolean)
    .join(' ')
  return {
    id: props.id,
    name: props.id,
    'aria-invalid': props.error ? 'true' : 'false',
    'aria-describedby': describedBy || undefined,
    'aria-required': props.required ? 'true' : undefined,
  }
})
</script>

<template>
  <div class="field">
    <label :for="id">
      {{ label }}<span v-if="!required" class="muted"> (optional)</span>
    </label>
    <p v-if="hint" :id="hintId" class="field__hint">{{ hint }}</p>
    <slot :attrs="attrs" />
    <p v-if="error" :id="errorId" class="field__error">{{ error }}</p>
  </div>
</template>
