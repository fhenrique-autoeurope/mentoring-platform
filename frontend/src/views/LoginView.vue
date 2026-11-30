<script setup>
import { computed, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import FormField from '../components/FormField.vue'
import ErrorSummary from '../components/ErrorSummary.vue'
import { useAuthStore } from '../stores/auth'
import { useFormErrors } from '../composables/useFormErrors'
import { validateLogin } from '../utils/validation'
import { safeRedirect } from '../router/guards'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

const email = ref('')
const password = ref('')
const showPassword = ref(false)
const submitting = ref(false)
const form = useFormErrors(['email', 'password'])
const summary = ref(null)

const sessionExpired = route.query.expired === '1'

// Pass the post-login target on to sign-up only when it is a safe in-app path.
const registerLink = computed(() => {
  const redirect = safeRedirect(route.query.redirect)
  return { name: 'register', query: redirect ? { redirect } : {} }
})

async function submit() {
  const clientErrors = validateLogin({ email: email.value, password: password.value })
  if (Object.keys(clientErrors).length) {
    form.set(clientErrors)
    summary.value?.focus()
    return
  }
  submitting.value = true
  form.clear()
  try {
    await auth.login({ email: email.value.trim(), password: password.value })
    await router.replace(safeRedirect(route.query.redirect) ?? { name: 'home' })
  } catch (error) {
    if (error.status === 422) {
      // Wrong credentials come back as an "email" error; show them as one
      // message so we do not hint which of the two fields was wrong.
      const message = error.fieldError('email') || error.fieldError('password') || error.message
      form.set({}, message)
    } else {
      form.setFromApi(error)
    }
    password.value = ''
    summary.value?.focus()
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <section class="stack auth-page">
    <h1>Log in</h1>
    <p v-if="sessionExpired" class="alert alert--warning" role="status">
      Your session ended. Log in again to continue.
    </p>

    <ErrorSummary ref="summary" :items="form.summary.value" :general="form.general.value" />

    <form class="form" novalidate @submit.prevent="submit">
      <FormField id="email" label="Email" :error="form.errors.email" required v-slot="{ attrs }">
        <input
          v-bind="attrs"
          v-model="email"
          type="email"
          autocomplete="email"
          inputmode="email"
          @input="form.clearField('email')"
        />
      </FormField>

      <FormField id="password" label="Password" :error="form.errors.password" required v-slot="{ attrs }">
        <input
          v-bind="attrs"
          v-model="password"
          :type="showPassword ? 'text' : 'password'"
          autocomplete="current-password"
          @input="form.clearField('password')"
        />
      </FormField>
      <label class="checkbox">
        <input v-model="showPassword" type="checkbox" />
        Show password
      </label>

      <div class="actions">
        <button type="submit" class="btn btn--primary" :disabled="submitting">
          {{ submitting ? 'Logging in…' : 'Log in' }}
        </button>
      </div>
    </form>

    <p>
      New here?
      <RouterLink :to="registerLink">Create an account</RouterLink>
    </p>
  </section>
</template>
