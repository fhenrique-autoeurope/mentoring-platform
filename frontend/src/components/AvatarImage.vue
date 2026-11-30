<script setup>
import { computed, ref, watch } from 'vue'
import { initials, isHttpsUrl } from '../utils/profile'

// Avatar from a user-provided URL, with initials when there is no URL or the
// image fails to load. Decorative by default (the name is shown next to it).
const props = defineProps({
  src: { type: String, default: null },
  name: { type: String, default: '' },
  size: { type: Number, default: 96 },
  alt: { type: String, default: '' },
})

const failed = ref(false)
watch(
  () => props.src,
  () => {
    failed.value = false
  },
)

const showImage = computed(() => isHttpsUrl(props.src) && !failed.value)
const style = computed(() => ({ width: `${props.size}px`, height: `${props.size}px`, fontSize: `${props.size / 2.6}px` }))
</script>

<template>
  <img
    v-if="showImage"
    class="avatar"
    :src="src"
    :alt="alt"
    :style="style"
    referrerpolicy="no-referrer"
    loading="lazy"
    @error="failed = true"
  />
  <span v-else class="avatar avatar--initials" :style="style" aria-hidden="true">{{ initials(name) }}</span>
</template>

<style scoped>
.avatar {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  object-fit: cover;
  background: var(--accent-bg);
  color: var(--accent);
  font-weight: 700;
}
</style>
