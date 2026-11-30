import { computed, reactive, ref } from 'vue'

/**
 * Field errors for a form, from client checks or a Laravel 422 response.
 *
 *   const form = useFormErrors()
 *   form.set(validate(values))     // {email: 'Enter your email.'}
 *   form.setFromApi(apiError)      // ApiError with errors: {email: ['...']}
 *   form.errors.email              // 'Enter your email.'
 *   form.summary                   // [{field, message}] in field order
 */
export function useFormErrors(fieldOrder = []) {
  const errors = reactive({})
  /** Error that is not about one field (wrong credentials, server down...). */
  const general = ref('')

  function clear() {
    Object.keys(errors).forEach((key) => delete errors[key])
    general.value = ''
  }

  function set(fieldErrors = {}, generalMessage = '') {
    clear()
    for (const [field, message] of Object.entries(fieldErrors)) {
      const text = Array.isArray(message) ? message[0] : message
      if (text) errors[field] = text
    }
    general.value = generalMessage
  }

  function setFromApi(error) {
    const fields = error?.errors && Object.keys(error.errors).length > 0 ? error.errors : {}
    set(fields, Object.keys(fields).length === 0 ? error?.message ?? 'The request failed. Please try again.' : '')
  }

  function clearField(field) {
    delete errors[field]
  }

  const hasErrors = computed(() => Object.keys(errors).length > 0 || general.value !== '')

  const summary = computed(() => {
    const known = fieldOrder.filter((f) => errors[f])
    const other = Object.keys(errors).filter((f) => !fieldOrder.includes(f))
    return [...known, ...other].map((field) => ({ field, message: errors[field] }))
  })

  return { errors, general, hasErrors, summary, set, setFromApi, clear, clearField }
}
