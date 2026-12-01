import { ref } from 'vue'

/**
 * Set when opening a page failed (e.g. its code could not be downloaded
 * because the network dropped). The layout shows a message with a retry, so
 * the user is never left on the old page with no explanation.
 * Shape: {message, to} | null.
 */
export const navigationError = ref(null)

/** Register the handlers on a router. */
export function installNavigationErrors(router) {
  router.onError((error, to) => {
    navigationError.value = {
      message: "We could not open that page. Check your connection and try again.",
      to: to?.fullPath ?? null,
      detail: error?.message ?? '',
    }
  })
  // Any successful navigation clears the message.
  router.afterEach((to, from, failure) => {
    if (!failure) navigationError.value = null
  })
}
