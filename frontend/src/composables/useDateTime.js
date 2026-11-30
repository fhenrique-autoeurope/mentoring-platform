import { computed } from 'vue'
import { useAuthStore } from '../stores/auth'
import {
  formatDate,
  formatDateTime,
  formatRange,
  formatTime,
  timeZoneLabel,
  toZonedInputValue,
  zonedInputToUtcIso,
} from '../utils/datetime'

/**
 * Date helpers bound to the active user's time zone (saved zone when signed
 * in, else the browser's). Use this in components instead of the raw helpers.
 */
export function useDateTime() {
  const auth = useAuthStore()
  const timeZone = computed(() => auth.timeZone)
  const zone = () => ({ timeZone: timeZone.value })

  return {
    timeZone,
    timeZoneLabel: computed(() => timeZoneLabel(timeZone.value)),
    formatDateTime: (value, options = {}) => formatDateTime(value, { ...zone(), ...options }),
    formatDate: (value, options = {}) => formatDate(value, { ...zone(), ...options }),
    formatTime: (value, options = {}) => formatTime(value, { ...zone(), ...options }),
    formatRange: (start, end, options = {}) => formatRange(start, end, { ...zone(), ...options }),
    toInputValue: (value) => toZonedInputValue(value, timeZone.value),
    fromInputValue: (localValue) => zonedInputToUtcIso(localValue, timeZone.value),
  }
}
