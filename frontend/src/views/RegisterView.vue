<script setup>
import { computed, nextTick, reactive, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import FormField from '../components/FormField.vue'
import ErrorSummary from '../components/ErrorSummary.vue'
import TimeZoneSelect from '../components/TimeZoneSelect.vue'
import { useAuthStore } from '../stores/auth'
import { useFormErrors } from '../composables/useFormErrors'
import { validateRegistration, NAME_MAX_LENGTH, PASSWORD_MIN_LENGTH, PASSWORD_MAX_BYTES } from '../utils/validation'
import { browserTimeZone, isValidTimeZone, timeZoneLabel } from '../utils/datetime'

const FIELDS = ['role', 'name', 'email', 'password', 'password_confirmation', 'timezone']

const ROLE_INFO = {
  mentor: {
    title: 'Mentor',
    text: 'Share your experience. Publish free time slots with your hourly price so mentees can book you.',
  },
  mentee: {
    title: 'Mentee',
    text: 'Get help from experienced people. Search mentors by skill and book an open slot.',
  },
}

const auth = useAuthStore()
const router = useRouter()

const values = reactive({
  role: '',
  name: '',
  email: '',
  password: '',
  password_confirmation: '',
  timezone: browserTimeZone(),
})
const showPassword = ref(false)
/** 'form' -> 'confirm' -> account created */
const step = ref('form')
const submitting = ref(false)
const form = useFormErrors(FIELDS)
const summary = ref(null)
const confirmHeading = ref(null)

const roleTitle = computed(() => ROLE_INFO[values.role]?.title ?? '')

function review() {
  const errors = validateRegistration(values, { isValidTimeZone })
  if (Object.keys(errors).length) {
    form.set(errors)
    summary.value?.focus()
    return
  }
  form.clear()
  step.value = 'confirm'
  nextTick(() => confirmHeading.value?.focus())
}

function backToForm() {
  step.value = 'form'
}

async function createAccount() {
  submitting.value = true
  form.clear()
  try {
    await auth.register({
      name: values.name.trim(),
      email: values.email.trim(),
      password: values.password,
      password_confirmation: values.password_confirmation,
      role: values.role,
      timezone: values.timezone,
    })
    await router.replace({ name: 'welcome' })
  } catch (error) {
    // Field errors (e.g. email already taken) are fixed on the form step.
    form.setFromApi(error)
    step.value = 'form'
    summary.value?.focus()
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <section class="stack auth-page">
    <h1>Create your account</h1>

    <ErrorSummary ref="summary" :items="form.summary.value" :general="form.general.value" />

    <form v-if="step === 'form'" class="form" novalidate @submit.prevent="review">
      <!-- radiogroup (not fieldset) so aria-invalid/aria-required are valid ARIA -->
      <div
        id="role"
        class="field"
        role="radiogroup"
        tabindex="-1"
        aria-labelledby="role-label"
        aria-required="true"
        :aria-invalid="form.errors.role ? 'true' : 'false'"
        :aria-describedby="form.errors.role ? 'role-error' : undefined"
      >
        <p id="role-label" class="field__label">I want to join as</p>
        <div class="role-options">
          <label v-for="(info, key) in ROLE_INFO" :key="key" class="role-option" :class="{ 'is-selected': values.role === key }">
            <input
              v-model="values.role"
              type="radio"
              name="role"
              :value="key"
              @change="form.clearField('role')"
            />
            <span class="role-option__title">{{ info.title }}</span>
            <span class="role-option__text">{{ info.text }}</span>
          </label>
        </div>
        <p v-if="form.errors.role" id="role-error" class="field__error">{{ form.errors.role }}</p>
      </div>

      <FormField id="name" label="Full name" :error="form.errors.name" required v-slot="{ attrs }">
        <input
          v-bind="attrs"
          v-model="values.name"
          type="text"
          autocomplete="name"
          :maxlength="NAME_MAX_LENGTH"
          @input="form.clearField('name')"
        />
      </FormField>

      <FormField id="email" label="Email" :error="form.errors.email" required v-slot="{ attrs }">
        <input
          v-bind="attrs"
          v-model="values.email"
          type="email"
          autocomplete="email"
          inputmode="email"
          @input="form.clearField('email')"
        />
      </FormField>

      <FormField
        id="password"
        label="Password"
        :hint="`${PASSWORD_MIN_LENGTH} to ${PASSWORD_MAX_BYTES} characters.`"
        :error="form.errors.password"
        required
        v-slot="{ attrs }"
      >
        <input
          v-bind="attrs"
          v-model="values.password"
          :type="showPassword ? 'text' : 'password'"
          autocomplete="new-password"
          @input="form.clearField('password')"
        />
      </FormField>

      <FormField
        id="password_confirmation"
        label="Repeat password"
        :error="form.errors.password_confirmation"
        required
        v-slot="{ attrs }"
      >
        <input
          v-bind="attrs"
          v-model="values.password_confirmation"
          :type="showPassword ? 'text' : 'password'"
          autocomplete="new-password"
          @input="form.clearField('password_confirmation')"
        />
      </FormField>
      <label class="checkbox">
        <input v-model="showPassword" type="checkbox" />
        Show passwords
      </label>

      <FormField
        id="timezone"
        label="Time zone"
        hint="All session times are shown in this time zone. You can change it later."
        :error="form.errors.timezone"
        required
        v-slot="{ attrs }"
      >
        <TimeZoneSelect v-bind="attrs" v-model="values.timezone" @change="form.clearField('timezone')" />
      </FormField>

      <div class="actions">
        <button type="submit" class="btn btn--primary">Continue</button>
      </div>
    </form>

    <div v-else class="card stack confirm">
      <h2 ref="confirmHeading" tabindex="-1">Confirm your {{ roleTitle.toLowerCase() }} account</h2>
      <p>
        You are creating a <strong>{{ roleTitle.toLowerCase() }}</strong> account.
        The role cannot be changed after the account is created.
      </p>
      <dl class="summary-list">
        <div>
          <dt>Role</dt>
          <dd>{{ roleTitle }}</dd>
        </div>
        <div>
          <dt>Name</dt>
          <dd>{{ values.name }}</dd>
        </div>
        <div>
          <dt>Email</dt>
          <dd>{{ values.email }}</dd>
        </div>
        <div>
          <dt>Time zone</dt>
          <dd>{{ timeZoneLabel(values.timezone) }}</dd>
        </div>
      </dl>
      <div class="actions">
        <button type="button" class="btn btn--primary" :disabled="submitting" @click="createAccount">
          {{ submitting ? 'Creating account…' : `Create ${roleTitle.toLowerCase()} account` }}
        </button>
        <button type="button" class="btn" :disabled="submitting" @click="backToForm">Go back and change</button>
      </div>
    </div>

    <p>
      Already have an account?
      <RouterLink :to="{ name: 'login' }">Log in</RouterLink>
    </p>
  </section>
</template>

<style scoped>
.role-options {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
  gap: 0.75rem;
}

.role-option {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 0.25rem 0.75rem;
  padding: 1rem;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  cursor: pointer;
}

.role-option.is-selected {
  border-color: var(--accent);
  background: var(--accent-bg);
}

.role-option input {
  grid-row: span 2;
  margin-top: 0.3rem;
}

.role-option__title {
  font-weight: 700;
  color: var(--text-h);
}

.role-option__text {
  font-size: 0.875rem;
  color: var(--muted);
}

[role='radiogroup'][aria-invalid='true'] .role-option {
  border-color: var(--danger);
}

.confirm h2:focus {
  outline: none;
}
</style>
