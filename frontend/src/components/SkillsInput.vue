<script setup>
import { ref } from 'vue'
import { LIMITS, normalizeSkill } from '../utils/profile'

// Tag-style input for skills. v-model is a string array. Type a skill and
// press Enter or comma to add it; each chip has a remove button.
// Extra attrs (id, aria-*) from FormField go on the text input.
defineOptions({ inheritAttrs: false })

const skills = defineModel({ type: Array, default: () => [] })
const props = defineProps({
  max: { type: Number, default: LIMITS.skills },
  maxLength: { type: Number, default: LIMITS.skillLength },
})

const draft = ref('')
const notice = ref('')

function add() {
  const skill = normalizeSkill(draft.value.replace(/,/g, ' '))
  notice.value = ''
  if (!skill) return
  if (skill.length > props.maxLength) {
    notice.value = `A skill can have at most ${props.maxLength} characters.`
    return
  }
  if (skills.value.includes(skill)) {
    notice.value = `"${skill}" is already in your list.`
    draft.value = ''
    return
  }
  if (skills.value.length >= props.max) {
    notice.value = `You can add at most ${props.max} skills. Remove one first.`
    return
  }
  skills.value = [...skills.value, skill]
  draft.value = ''
  notice.value = `Added ${skill}.`
}

function remove(skill) {
  skills.value = skills.value.filter((s) => s !== skill)
  notice.value = `Removed ${skill}.`
}

function onKeydown(event) {
  if (event.key === 'Enter' || event.key === ',') {
    event.preventDefault()
    add()
  }
}
</script>

<template>
  <div class="skills-input">
    <ul v-if="skills.length" class="chips" aria-label="Your skills">
      <li v-for="skill in skills" :key="skill" class="chip">
        <span>{{ skill }}</span>
        <button type="button" class="chip__remove" :aria-label="`Remove skill ${skill}`" @click="remove(skill)">
          ×
        </button>
      </li>
    </ul>
    <div class="skills-input__row">
      <input
        v-bind="$attrs"
        v-model="draft"
        type="text"
        :maxlength="maxLength + 10"
        autocomplete="off"
        placeholder="e.g. vue, laravel, career growth"
        @keydown="onKeydown"
      />
      <button type="button" class="btn" :disabled="!draft.trim()" @click="add">Add</button>
    </div>
    <p class="field__hint" aria-live="polite">
      {{ notice || `${skills.length} of ${max} skills. Press Enter to add.` }}
    </p>
  </div>
</template>

<style scoped>
.skills-input {
  display: grid;
  gap: 0.5rem;
}

.skills-input__row {
  display: flex;
  gap: 0.5rem;
}
</style>
