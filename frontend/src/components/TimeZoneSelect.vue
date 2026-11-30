<script setup>
import { computed } from 'vue'
import { browserTimeZone, listTimeZones, timeZoneLabel } from '../utils/datetime'

// <select> of IANA time zones with their current offset. Pass FormField attrs
// through v-bind; v-model is the zone name ("Europe/Lisbon").
const model = defineModel({ type: String, default: '' })

const detected = browserTimeZone()
const now = new Date()

// Every zone once: the detected one sits in its own group, not again below.
const options = computed(() => {
  const zones = listTimeZones().filter((zone) => zone !== detected)
  if (model.value && model.value !== detected && !zones.includes(model.value)) zones.unshift(model.value)
  return zones.map((zone) => ({ value: zone, label: timeZoneLabel(zone, now) }))
})
</script>

<template>
  <select v-model="model">
    <option value="" disabled>Choose a time zone</option>
    <optgroup label="Detected on this device">
      <option :value="detected">{{ timeZoneLabel(detected, now) }}</option>
    </optgroup>
    <optgroup label="All time zones">
      <option v-for="option in options" :key="option.value" :value="option.value">{{ option.label }}</option>
    </optgroup>
  </select>
</template>
