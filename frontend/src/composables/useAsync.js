import { ref, shallowRef } from 'vue'

/**
 * Standard loading / error / data state for one async call, so every screen
 * handles them the same way (pair with LoadingState, ErrorState, EmptyState).
 *
 *   const { data, loading, error, run } = useAsync(() => api.get('/api/profile').then(unwrap))
 *
 * Only the latest call updates the state, so a slow earlier response never
 * overwrites a newer one. `run` resolves to the result, or undefined on error.
 */
export function useAsync(fn, { immediate = true, initialData = null } = {}) {
  const data = shallowRef(initialData)
  const error = shallowRef(null)
  const loading = ref(false)
  let latest = 0

  async function run(...args) {
    const call = ++latest
    loading.value = true
    error.value = null
    try {
      const result = await fn(...args)
      if (call === latest) data.value = result
      return result
    } catch (err) {
      if (call === latest) error.value = err
      return undefined
    } finally {
      if (call === latest) loading.value = false
    }
  }

  if (immediate) run()

  return { data, error, loading, run }
}
