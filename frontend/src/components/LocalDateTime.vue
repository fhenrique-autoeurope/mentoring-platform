<script setup>
import { computed } from 'vue'
import { useDateTime } from '../composables/useDateTime'
import { toUtcIso } from '../utils/datetime'

// Shows a UTC instant (or a start/end range) in the active user's time zone,
// inside a <time> element whose datetime attribute keeps the exact UTC value.
const props = defineProps({
  value: { type: [String, Number, Date], default: null },
  /** End instant: renders a range ("Tue, 1 Dec 2026, 09:00–10:00 (GMT)"). */
  end: { type: [String, Number, Date], default: null },
  /** 'datetime' | 'date' | 'time' */
  format: { type: String, default: 'datetime' },
  /** Show the zone offset, e.g. "(GMT+01:00)". */
  withZone: { type: Boolean, default: true },
  /** Text when the value is missing or invalid. */
  fallback: { type: String, default: '—' },
})

const dt = useDateTime()

const iso = computed(() => toUtcIso(props.value))

const text = computed(() => {
  if (!iso.value) return props.fallback
  if (props.end) return dt.formatRange(props.value, props.end, { withZone: props.withZone })
  if (props.format === 'date') return dt.formatDate(props.value)
  if (props.format === 'time') return dt.formatTime(props.value, { withZone: props.withZone })
  return dt.formatDateTime(props.value, { withZone: props.withZone })
})

const title = computed(() => {
  if (!iso.value) return undefined
  const endIso = props.end ? toUtcIso(props.end) : null
  const utc = endIso ? `${iso.value} – ${endIso}` : iso.value
  return `${utc} (UTC). Shown in ${dt.timeZone.value}.`
})
</script>

<template>
  <time v-if="iso" :datetime="iso" :title="title">{{ text }}</time>
  <span v-else>{{ fallback }}</span>
</template>
