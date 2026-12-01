<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import EmptyState from '../components/EmptyState.vue'
import ErrorState from '../components/ErrorState.vue'
import LoadingState from '../components/LoadingState.vue'
import SlotForm from '../components/SlotForm.vue'
import { createSlot, deleteSlot, hasUpcomingSlots, listMySlots, updateSlot } from '../api/slots'
import { useAsync } from '../composables/useAsync'
import { useDateTime } from '../composables/useDateTime'
import { formatMinutes } from '../config/slotRules'
import {
  addDays,
  groupByLocalDate,
  isEditable,
  localDate,
  newSlotForm,
  slotState,
  slotToForm,
  startOfWeek,
  weekDates,
  weekWindow,
} from '../utils/agenda'

// Mentor agenda: one week at a time, in the mentor's own time zone.
const dt = useDateTime()
const zone = dt.timeZone

const today = computed(() => localDate(new Date(), zone.value))
const weekStart = ref(startOfWeek(localDate(new Date(), zone.value)))
const days = computed(() => weekDates(weekStart.value))
const isCurrentWeek = computed(() => weekStart.value === startOfWeek(today.value))

const notice = ref('')
const actionError = ref('')
/** null | {mode: 'add'|'edit', slot, initial} */
const editor = ref(null)
const confirmingDelete = ref(null)
const deleting = ref(false)

/** False when the mentor has no upcoming slots at all (first-run empty state). */
const hasAny = ref(true)

// Which week (and zone) the slots on screen belong to. While another week is
// loading, the old slots are not shown under the new dates: a loading state is.
const loadedFor = ref('')
const viewKey = computed(() => `${weekStart.value}|${zone.value}`)
const showingOtherWeek = computed(() => loadedFor.value !== viewKey.value)

const { data: slots, loading, error, run: load } = useAsync(
  async () => {
    const key = viewKey.value
    const range = weekWindow(weekStart.value, zone.value)
    const [week, anyUpcoming] = await Promise.all([listMySlots(range), hasUpcomingSlots()])
    hasAny.value = anyUpcoming || week.length > 0
    if (key === viewKey.value) loadedFor.value = key
    return week
  },
  { immediate: false, initialData: [] },
)

watch([weekStart, zone], () => load(), { immediate: true })

const byDay = computed(() => groupByLocalDate(slots.value ?? [], zone.value))
const weekLabel = computed(() => {
  const first = dt.formatDate(`${days.value[0]}T12:00:00Z`, { timeZone: 'UTC' })
  const last = dt.formatDate(`${days.value[6]}T12:00:00Z`, { timeZone: 'UTC' })
  return `${first} – ${last}`
})

function dayLabel(date) {
  // Noon UTC on that calendar date, formatted in UTC: the label is the date itself.
  return dt.formatDate(`${date}T12:00:00Z`, { timeZone: 'UTC' })
}

function moveWeek(delta) {
  weekStart.value = addDays(weekStart.value, 7 * delta)
  editor.value = null
}

function goToday() {
  weekStart.value = startOfWeek(today.value)
}

function openAdd(date = null) {
  notice.value = ''
  actionError.value = ''
  confirmingDelete.value = null
  editor.value = { mode: 'add', slot: null, initial: newSlotForm(date ?? (isCurrentWeek.value ? today.value : weekStart.value), zone.value) }
}

function openEdit(slot) {
  notice.value = ''
  actionError.value = ''
  confirmingDelete.value = null
  editor.value = { mode: 'edit', slot, initial: slotToForm(slot, zone.value) }
}

async function saveSlot(payload) {
  const target = editor.value
  try {
    return target.mode === 'edit' ? await updateSlot(target.slot.id, payload) : await createSlot(payload)
  } catch (err) {
    if (err.status === 409 || err.status === 404) {
      // The slot was booked, started or removed meanwhile: close the form and
      // refresh the week so the list never shows a stale open slot.
      editor.value = null
      await onConflict(err)
      return null
    }
    throw err
  }
}

async function onSaved(saved) {
  const mode = editor.value.mode
  editor.value = null
  const savedWeek = startOfWeek(localDate(saved.starts_at, zone.value))
  notice.value = `${mode === 'edit' ? 'Slot changed' : 'Slot added'}: ${dt.formatRange(saved.starts_at, saved.ends_at)}.`
  if (savedWeek !== weekStart.value) weekStart.value = savedWeek // the watcher reloads
  else await load()
}

async function onConflict(err) {
  // 409: booked or started meanwhile. Show why and refresh the week.
  actionError.value = err.message
  await load()
}

async function confirmDelete(slot) {
  deleting.value = true
  actionError.value = ''
  try {
    await deleteSlot(slot.id)
    confirmingDelete.value = null
    notice.value = `Slot removed: ${dt.formatRange(slot.starts_at, slot.ends_at)}.`
    await load()
  } catch (err) {
    confirmingDelete.value = null
    if (err.status === 409 || err.status === 404) await onConflict(err)
    else actionError.value = err.message
  } finally {
    deleting.value = false
  }
}

function askDelete(slot) {
  notice.value = ''
  actionError.value = ''
  editor.value = null
  confirmingDelete.value = slot.id
  nextTick(() => document.getElementById(`confirm-delete-${slot.id}`)?.focus())
}

const STATE_LABEL = { open: 'Open', booked: 'Booked', past: 'Started' }
</script>

<template>
  <section class="stack agenda">
    <div class="page-head">
      <div>
        <h1>My agenda</h1>
        <p class="muted">
          Times are shown in your time zone, <strong>{{ dt.timeZoneLabel.value }}</strong>.
          <RouterLink :to="{ name: 'profile-edit' }">Change time zone</RouterLink>
        </p>
      </div>
      <button type="button" class="btn btn--primary" @click="openAdd()">Add a slot</button>
    </div>

    <p v-if="notice" class="alert alert--success" role="status">{{ notice }}</p>
    <p v-if="actionError" class="alert alert--error" role="alert">{{ actionError }}</p>

    <SlotForm
      v-if="editor"
      :key="editor.slot?.id ?? 'new'"
      :initial="editor.initial"
      :slot="editor.slot"
      :others="slots ?? []"
      :save="saveSlot"
      @saved="onSaved"
      @cancel="editor = null"
    />

    <nav class="week-nav" aria-label="Week">
      <button type="button" class="btn" @click="moveWeek(-1)">
        <span aria-hidden="true">←</span> Previous week
      </button>
      <p class="week-nav__label" aria-live="polite">
        <strong>{{ weekLabel }}</strong>
        <button v-if="!isCurrentWeek" type="button" class="btn btn--link" @click="goToday">This week</button>
      </p>
      <button type="button" class="btn" @click="moveWeek(1)">
        Next week <span aria-hidden="true">→</span>
      </button>
    </nav>

    <LoadingState v-if="loading && (showingOtherWeek || !(slots && slots.length))" label="Loading your agenda…" />
    <ErrorState v-else-if="error" title="We could not load your agenda" :error="error" @retry="load" />

    <template v-else>
      <EmptyState
        v-if="!hasAny && !editor"
        title="You have not published any free time yet"
        message="Mentees can only book times you publish. Add a free slot with a date, a start and an end time; it appears on your public profile and in search straight away. You can change or remove it until someone books it."
      >
        <button type="button" class="btn btn--primary" @click="openAdd()">Add your first slot</button>
      </EmptyState>

      <ol class="week">
        <li v-for="date in days" :key="date" class="day" :class="{ 'day--today': date === today, 'day--past': date < today }">
          <div class="day__head">
            <h2 class="day__title">
              {{ dayLabel(date) }}
              <span v-if="date === today" class="badge">Today</span>
            </h2>
            <button
              v-if="date >= today"
              type="button"
              class="btn btn--link"
              @click="openAdd(date)"
            >
              Add<span class="visually-hidden"> a slot on {{ dayLabel(date) }}</span>
            </button>
          </div>

          <ul v-if="byDay[date]?.length" class="slots">
            <li
              v-for="slot in byDay[date]"
              :key="slot.id"
              class="slot"
              :class="`slot--${slotState(slot)}`"
            >
              <div class="slot__main">
                <span class="slot__time">
                  <time :datetime="slot.starts_at">{{ dt.formatTime(slot.starts_at) }}</time>–<time :datetime="slot.ends_at">{{ dt.formatTime(slot.ends_at) }}</time>
                  <span v-if="localDate(slot.ends_at, zone) !== date" class="muted"> (next day)</span>
                </span>
                <span class="muted">{{ formatMinutes(slot.duration_minutes) }}</span>
                <span class="slot__status" :class="`slot__status--${slotState(slot)}`">
                  <span v-if="slotState(slot) === 'booked'" aria-hidden="true">🔒 </span>{{ STATE_LABEL[slotState(slot)] }}
                </span>
              </div>

              <p v-if="slotState(slot) === 'booked'" class="slot__note">
                A mentee booked this slot, so it cannot be changed or removed here.
              </p>

              <div v-if="isEditable(slot) && confirmingDelete !== slot.id" class="slot__actions">
                <button type="button" class="btn btn--link" @click="openEdit(slot)">
                  Change<span class="visually-hidden"> slot {{ dt.formatRange(slot.starts_at, slot.ends_at) }}</span>
                </button>
                <button type="button" class="btn btn--link slot__remove" @click="askDelete(slot)">
                  Remove<span class="visually-hidden"> slot {{ dt.formatRange(slot.starts_at, slot.ends_at) }}</span>
                </button>
              </div>

              <div v-if="confirmingDelete === slot.id" class="slot__confirm" role="group" :aria-label="`Remove slot ${dt.formatRange(slot.starts_at, slot.ends_at)}`">
                <p>Remove this slot? Mentees will no longer see it.</p>
                <div class="actions">
                  <button :id="`confirm-delete-${slot.id}`" type="button" class="btn btn--danger" :disabled="deleting" @click="confirmDelete(slot)">
                    {{ deleting ? 'Removing…' : 'Yes, remove' }}
                  </button>
                  <button type="button" class="btn" :disabled="deleting" @click="confirmingDelete = null">Keep it</button>
                </div>
              </div>
            </li>
          </ul>
          <p v-else class="muted day__empty">No slots</p>
        </li>
      </ol>
    </template>
  </section>
</template>

<style scoped>
.page-head {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem;
  align-items: flex-start;
  justify-content: space-between;
}

.page-head h1 + p {
  margin-top: 0.5rem;
}

.week-nav {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  align-items: center;
  justify-content: space-between;
}

.week-nav__label {
  display: flex;
  gap: 0.75rem;
  align-items: center;
}

.week {
  display: grid;
  gap: 0.75rem;
  list-style: none;
  margin: 0;
  padding: 0;
}

.day {
  padding: 0.75rem 1rem;
  border: 1px solid var(--border);
  border-radius: var(--radius);
}

.day--today {
  border-color: var(--accent);
}

.day--past {
  opacity: 0.7;
}

.day__head {
  display: flex;
  gap: 1rem;
  align-items: center;
  justify-content: space-between;
}

.day__title {
  font-size: 1rem;
  display: flex;
  gap: 0.5rem;
  align-items: center;
}

.day__empty {
  margin-top: 0.25rem;
  font-size: 0.875rem;
}

.slots {
  display: grid;
  gap: 0.5rem;
  list-style: none;
  margin: 0.5rem 0 0;
  padding: 0;
}

.slot {
  display: grid;
  gap: 0.375rem;
  padding: 0.625rem 0.75rem;
  border-radius: var(--radius);
  border-left: 4px solid var(--accent);
  background: var(--accent-bg);
}

.slot--booked {
  border-left-color: var(--warning);
  background: var(--warning-bg);
}

.slot--past {
  border-left-color: var(--border);
  background: var(--surface);
}

.slot__main {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 1rem;
  align-items: baseline;
}

.slot__time {
  font-weight: 700;
  color: var(--text-h);
  font-variant-numeric: tabular-nums;
}

.slot__status {
  font-size: 0.8125rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.slot__status--open {
  color: var(--accent);
}

.slot__status--booked {
  color: var(--warning);
}

.slot__status--past {
  color: var(--muted);
}

.slot__note {
  font-size: 0.875rem;
  color: var(--warning);
}

.slot__actions {
  display: flex;
  gap: 1rem;
}

.slot__remove {
  color: var(--danger);
}

.slot__confirm {
  display: grid;
  gap: 0.5rem;
}
</style>
