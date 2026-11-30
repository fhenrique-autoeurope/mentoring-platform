<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { RouterLink, onBeforeRouteLeave } from 'vue-router'
import FormField from '../components/FormField.vue'
import ErrorSummary from '../components/ErrorSummary.vue'
import ErrorState from '../components/ErrorState.vue'
import LoadingState from '../components/LoadingState.vue'
import SkillsInput from '../components/SkillsInput.vue'
import AvatarImage from '../components/AvatarImage.vue'
import TimeZoneSelect from '../components/TimeZoneSelect.vue'
import { api, unwrap } from '../api/client'
import { useAsync } from '../composables/useAsync'
import { useFormErrors } from '../composables/useFormErrors'
import { useAuthStore } from '../stores/auth'
import { centsToInput, formatPrice, inputToCents } from '../utils/money'
import {
  EXPERIENCE_LEVELS,
  FIELD_LABELS,
  LIMITS,
  fieldId,
  humanizeMessage,
  validateProfile,
} from '../utils/profile'

const auth = useAuthStore()

// Where each `missing_fields` entry is edited (element ids in this form).
const MISSING_TARGET = {
  bio: 'bio',
  skills: 'skills',
  experience_level: 'experience_level',
  links: 'add-link',
  avatar_url: 'avatar_url',
  hourly_price_cents: 'hourly_price',
  name: 'name',
  timezone: 'timezone',
}

const values = reactive({
  name: '',
  timezone: '',
  bio: '',
  skills: [],
  experience_level: '',
  links: [],
  avatar_url: '',
  price: '',
})
const initialSnapshot = ref('')

const form = useFormErrors()
const summary = ref(null)
const saving = ref(false)
const savedMessage = ref('')

const { data: profile, loading, error, run: load } = useAsync(async () => {
  const result = unwrap(await api.get('/api/profile'))
  fill(result)
  return result
})

const isMentor = computed(() => (profile.value?.role ?? auth.role) === 'mentor')
const currency = computed(() => profile.value?.currency || 'EUR')
const missing = computed(() =>
  (profile.value?.missing_fields ?? []).filter((field) => field !== 'hourly_price_cents' || isMentor.value),
)
const pricePreview = computed(() => {
  const cents = inputToCents(values.price)
  return Number.isFinite(cents) ? formatPrice(cents, currency.value) : ''
})

function snapshot() {
  return JSON.stringify(values)
}

const dirty = computed(() => initialSnapshot.value !== '' && snapshot() !== initialSnapshot.value)

function fill(p) {
  values.name = p.name ?? auth.user?.name ?? ''
  values.timezone = p.timezone ?? auth.user?.timezone ?? ''
  values.bio = p.bio ?? ''
  values.skills = [...(p.skills ?? [])]
  values.experience_level = p.experience_level ?? ''
  values.links = (p.links ?? []).map((link) => ({ label: link.label ?? '', url: link.url ?? '' }))
  values.avatar_url = p.avatar_url ?? ''
  values.price = centsToInput(p.hourly_price_cents)
  initialSnapshot.value = snapshot()
}

function addLink() {
  if (values.links.length >= LIMITS.links) return
  values.links.push({ label: '', url: '' })
  const index = values.links.length - 1
  requestAnimationFrame(() => document.getElementById(`links-${index}-label`)?.focus())
}

function removeLink(index) {
  values.links.splice(index, 1)
  form.clear()
}

function focusField(id) {
  const el = document.getElementById(id)
  el?.focus()
  el?.scrollIntoView?.({ block: 'center' })
}

function applyApiError(err) {
  const mapped = {}
  for (const [key, messages] of Object.entries(err.errors ?? {})) {
    const id = key === 'hourly_price_cents' ? 'hourly_price' : fieldId(key)
    mapped[id] = humanizeMessage(Array.isArray(messages) ? messages[0] : messages)
  }
  if (Object.keys(mapped).length) form.set(mapped)
  else form.set({}, err.message)
}

async function save() {
  savedMessage.value = ''
  const links = values.links
    .map((link) => ({ label: link.label.trim(), url: link.url.trim() }))
    .filter((link) => link.label || link.url)
  const hourlyPriceCents = isMentor.value ? inputToCents(values.price) : null
  const clientErrors = validateProfile(
    { ...values, links: values.links, hourly_price_cents: hourlyPriceCents },
    { isMentor: isMentor.value },
  )
  if (Object.keys(clientErrors).length) {
    form.set(clientErrors)
    summary.value?.focus()
    return
  }

  saving.value = true
  form.clear()
  try {
    // Name and time zone live on the account; the rest on the profile.
    const accountChanges = {}
    if (values.name.trim() !== (auth.user?.name ?? '')) accountChanges.name = values.name.trim()
    if (values.timezone && values.timezone !== auth.user?.timezone) accountChanges.timezone = values.timezone
    if (Object.keys(accountChanges).length) await auth.updateUser(accountChanges)

    const payload = {
      bio: values.bio.trim() || null,
      skills: values.skills,
      experience_level: values.experience_level || null,
      links,
      avatar_url: values.avatar_url.trim() || null,
    }
    if (isMentor.value) payload.hourly_price_cents = hourlyPriceCents

    const updated = unwrap(await api.put('/api/profile', payload))
    profile.value = updated
    fill(updated)
    savedMessage.value = 'Your profile is saved.'
  } catch (err) {
    applyApiError(err)
    summary.value?.focus()
  } finally {
    saving.value = false
  }
}

// Unsaved changes: ask before leaving the page or closing the tab.
onBeforeRouteLeave(() => {
  if (dirty.value && !saving.value) {
    return window.confirm('You have unsaved changes. Leave this page without saving them?')
  }
  return true
})

function onBeforeUnload(event) {
  if (dirty.value) {
    event.preventDefault()
    event.returnValue = ''
  }
}
onMounted(() => window.addEventListener('beforeunload', onBeforeUnload))
onBeforeUnmount(() => window.removeEventListener('beforeunload', onBeforeUnload))

</script>

<template>
  <section class="stack">
    <div class="page-head">
      <h1>My profile</h1>
      <RouterLink v-if="auth.user" class="btn" :to="{ name: 'profile-public', params: { id: auth.user.id } }">
        View public profile
      </RouterLink>
    </div>

    <LoadingState v-if="loading && !profile" label="Loading your profile…" />
    <ErrorState v-else-if="error && !profile" title="We could not load your profile" :error="error" @retry="load" />

    <template v-else-if="profile">
      <div v-if="missing.length" class="alert alert--warning completeness" role="status">
        <p class="state__title">Your profile is incomplete</p>
        <p>
          Others can already see it. Adding these makes it easier for
          {{ isMentor ? 'mentees to choose you' : 'mentors to help you' }}:
        </p>
        <ul>
          <li v-for="field in missing" :key="field">
            <a :href="`#${MISSING_TARGET[field] ?? field}`" @click.prevent="focusField(MISSING_TARGET[field] ?? field)">
              {{ FIELD_LABELS[field] ?? field }}
            </a>
          </li>
        </ul>
      </div>
      <p v-else class="alert alert--success" role="status">Your profile is complete.</p>

      <ErrorSummary ref="summary" :items="form.summary.value" :general="form.general.value" />

      <form class="form profile-form" novalidate @submit.prevent="save">
        <h2>About you</h2>

        <div class="avatar-row">
          <AvatarImage :src="values.avatar_url" :name="values.name" :size="72" />
          <FormField
            id="avatar_url"
            label="Avatar image URL"
            hint="A link to a square photo, starting with https://. No upload yet."
            :error="form.errors.avatar_url"
            v-slot="{ attrs }"
          >
            <input
              v-bind="attrs"
              v-model="values.avatar_url"
              type="url"
              inputmode="url"
              placeholder="https://…"
              @input="form.clearField('avatar_url')"
            />
          </FormField>
        </div>

        <FormField id="name" label="Name" :error="form.errors.name" required v-slot="{ attrs }">
          <input v-bind="attrs" v-model="values.name" type="text" autocomplete="name" @input="form.clearField('name')" />
        </FormField>

        <FormField
          id="bio"
          label="Bio"
          :hint="
            isMentor
              ? 'What you can help with, your background and how you like to run sessions.'
              : 'What you are working on and what kind of help you are looking for.'
          "
          :error="form.errors.bio"
          v-slot="{ attrs }"
        >
          <textarea v-bind="attrs" v-model="values.bio" rows="6" @input="form.clearField('bio')"></textarea>
          <p class="field__hint" :class="{ 'field__error': values.bio.length > LIMITS.bio }">
            {{ values.bio.length }} / {{ LIMITS.bio }} characters
          </p>
        </FormField>

        <FormField id="experience_level" label="Experience level" :error="form.errors.experience_level" v-slot="{ attrs }">
          <select v-bind="attrs" v-model="values.experience_level" @change="form.clearField('experience_level')">
            <option value="">Not set</option>
            <option v-for="level in EXPERIENCE_LEVELS" :key="level.value" :value="level.value">{{ level.label }}</option>
          </select>
        </FormField>

        <FormField
          id="skills"
          label="Skills"
          :hint="`Up to ${LIMITS.skills} skills. Mentees search mentors by skill.`"
          :error="form.errors.skills"
          v-slot="{ attrs }"
        >
          <SkillsInput v-bind="attrs" v-model="values.skills" @update:model-value="form.clearField('skills')" />
        </FormField>

        <fieldset id="links" class="field" tabindex="-1">
          <legend>Links <span class="muted">(optional)</span></legend>
          <p class="field__hint">Up to {{ LIMITS.links }} links, e.g. GitHub, LinkedIn or a personal site.</p>
          <p v-if="form.errors.links" class="field__error">{{ form.errors.links }}</p>
          <div v-for="(link, index) in values.links" :key="index" class="link-row">
            <FormField
              :id="`links-${index}-label`"
              :label="`Link ${index + 1} label`"
              :error="form.errors[`links-${index}-label`]"
              required
              v-slot="{ attrs }"
            >
              <input v-bind="attrs" v-model="link.label" type="text" :maxlength="LIMITS.linkLabel" placeholder="GitHub" />
            </FormField>
            <FormField
              :id="`links-${index}-url`"
              :label="`Link ${index + 1} address`"
              :error="form.errors[`links-${index}-url`]"
              required
              v-slot="{ attrs }"
            >
              <input v-bind="attrs" v-model="link.url" type="url" inputmode="url" placeholder="https://…" />
            </FormField>
            <button type="button" class="btn btn--danger link-row__remove" @click="removeLink(index)">
              Remove<span class="visually-hidden"> link {{ index + 1 }}</span>
            </button>
          </div>
          <div>
            <button
              id="add-link"
              type="button"
              class="btn"
              :disabled="values.links.length >= LIMITS.links"
              @click="addLink"
            >
              Add a link
            </button>
          </div>
        </fieldset>

        <template v-if="isMentor">
          <h2>Pricing</h2>
          <FormField
            id="hourly_price"
            :label="`Hourly price (${currency})`"
            hint="Shown to mentees on your profile and slots. No payment is taken in the app."
            :error="form.errors.hourly_price"
            v-slot="{ attrs }"
          >
            <input
              v-bind="attrs"
              v-model="values.price"
              type="text"
              inputmode="decimal"
              placeholder="45.00"
              @input="form.clearField('hourly_price')"
            />
            <p v-if="pricePreview" class="field__hint">Shown as {{ pricePreview }} per hour.</p>
          </FormField>
        </template>

        <h2>Account</h2>
        <FormField
          id="timezone"
          label="Time zone"
          hint="All dates and times in the app are shown in this time zone."
          :error="form.errors.timezone"
          required
          v-slot="{ attrs }"
        >
          <TimeZoneSelect v-bind="attrs" v-model="values.timezone" @change="form.clearField('timezone')" />
        </FormField>

        <div class="actions save-bar">
          <button type="submit" class="btn btn--primary" :disabled="saving">
            {{ saving ? 'Saving…' : 'Save profile' }}
          </button>
          <span v-if="dirty && !saving" class="muted">You have unsaved changes.</span>
          <span class="saved" role="status">{{ savedMessage && !dirty ? savedMessage : '' }}</span>
        </div>
      </form>
    </template>
  </section>
</template>

<style scoped>
.page-head {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem;
  align-items: center;
  justify-content: space-between;
}

.profile-form {
  max-width: 40rem;
}

.profile-form h2 {
  margin-top: 0.5rem;
}

.avatar-row {
  display: flex;
  gap: 1rem;
  align-items: flex-start;
}

.avatar-row > .field {
  flex: 1;
}

.completeness ul {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 1rem;
  margin: 0.5rem 0 0;
  padding-left: 1.25rem;
}

.completeness a {
  color: inherit;
}

.link-row {
  display: grid;
  grid-template-columns: 1fr 2fr auto;
  gap: 0.75rem;
  align-items: end;
}

@media (max-width: 640px) {
  .link-row {
    grid-template-columns: 1fr;
  }
}

.saved {
  color: var(--success);
  font-weight: 600;
}
</style>
