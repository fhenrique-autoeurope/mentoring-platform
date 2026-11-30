<script setup>
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import FormField from './FormField.vue'
import ErrorSummary from './ErrorSummary.vue'
import { useFormErrors } from '../composables/useFormErrors'
import { useDateTime } from '../composables/useDateTime'
import { SLOT_RULES, formatMinutes } from '../config/slotRules'
import { addDays, localDate, mapSlotApiErrors, slotFormTimes, validateSlotForm } from '../utils/agenda'

// Add or edit one slot. Times are typed in the mentor's time zone and sent in
// UTC. `save(payload)` does the API call; this component shows its errors.
const props = defineProps({
  /** {date, start, end, nextDay} */
  initial: { type: Object, required: true },
  /** Slot being edited, or null when adding. */
  slot: { type: Object, default: null },
  /** Loaded slots, for the overlap check. */
  others: { type: Array, default: () => [] },
  save: { type: Function, required: true },
})
const emit = defineEmits(['saved', 'cancel'])

const dt = useDateTime()
const values = reactive({ ...props.initial })
const form = useFormErrors(['date', 'start', 'end'])
const summary = ref(null)
const heading = ref(null)
const saving = ref(false)

const editing = computed(() => props.slot !== null)
const today = computed(() => localDate(new Date(), dt.timeZone.value))
const maxDate = computed(() => addDays(today.value, SLOT_RULES.maxDaysAhead))

// Live summary of what will be saved, in the mentor's zone with the offset.
const preview = computed(() => {
  const times = slotFormTimes(values, dt.timeZone.value)
  if (!times || times.minutes <= 0) return ''
  return `${dt.formatRange(times.starts_at, times.ends_at)} · ${formatMinutes(times.minutes)}`
})

onMounted(() => nextTick(() => heading.value?.focus()))

async function submit() {
  const { errors, payload } = validateSlotForm(values, {
    timeZone: dt.timeZone.value,
    others: props.others,
    ignoreId: props.slot?.id ?? null,
    formatRange: (a, b) => dt.formatRange(a, b),
  })
  if (!payload) {
    form.set(errors)
    summary.value?.focus()
    return
  }
  saving.value = true
  form.clear()
  try {
    const saved = await props.save(payload)
    if (saved) emit('saved', saved)
  } catch (error) {
    const fields = mapSlotApiErrors(error.errors)
    if (Object.keys(fields).length) form.set(fields)
    else form.set({}, error.message)
    summary.value?.focus()
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <section class="card stack slot-form" aria-labelledby="slot-form-title">
    <h2 id="slot-form-title" ref="heading" tabindex="-1">{{ editing ? 'Change slot' : 'Add a free slot' }}</h2>
    <p class="muted">
      Times are in your time zone, {{ dt.timeZoneLabel.value }}. A slot is {{ formatMinutes(SLOT_RULES.minMinutes) }}
      to {{ formatMinutes(SLOT_RULES.maxMinutes) }} long and can start up to {{ SLOT_RULES.maxDaysAhead }} days ahead.
    </p>

    <ErrorSummary ref="summary" :items="form.summary.value" :general="form.general.value" />

    <form class="slot-form__grid" novalidate @submit.prevent="submit">
      <FormField id="date" label="Date" :error="form.errors.date" required v-slot="{ attrs }">
        <input
          v-bind="attrs"
          v-model="values.date"
          type="date"
          :min="today"
          :max="maxDate"
          @input="form.clearField('date')"
        />
      </FormField>
      <FormField id="start" label="Start time" :error="form.errors.start" required v-slot="{ attrs }">
        <input v-bind="attrs" v-model="values.start" type="time" step="60" @input="form.clearField('start')" />
      </FormField>
      <FormField id="end" label="End time" :error="form.errors.end" required v-slot="{ attrs }">
        <input v-bind="attrs" v-model="values.end" type="time" step="60" @input="form.clearField('end')" />
      </FormField>
      <label class="checkbox slot-form__next-day">
        <input v-model="values.nextDay" type="checkbox" @change="form.clearField('end')" />
        Ends the next day (after midnight)
      </label>

      <p v-if="preview" class="slot-form__preview" aria-live="polite">{{ preview }}</p>

      <div class="actions slot-form__actions">
        <button type="submit" class="btn btn--primary" :disabled="saving">
          {{ saving ? 'Saving…' : editing ? 'Save changes' : 'Add slot' }}
        </button>
        <button type="button" class="btn" :disabled="saving" @click="emit('cancel')">Cancel</button>
      </div>
    </form>
  </section>
</template>

<style scoped>
.slot-form h2:focus {
  outline: none;
}

.slot-form__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1rem;
  align-items: start;
}

.slot-form__next-day,
.slot-form__preview,
.slot-form__actions {
  grid-column: 1 / -1;
}

.slot-form__preview {
  font-weight: 600;
  color: var(--text-h);
}

@media (max-width: 640px) {
  .slot-form__grid {
    grid-template-columns: 1fr;
  }
}
</style>
