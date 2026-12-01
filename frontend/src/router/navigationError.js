import { ref } from 'vue'

/**
 * Set when opening a page failed. The layout shows a message with a retry, so
 * the user is never left on the old page with no explanation.
 * Shape: {message, to, chunk, retrying} | null.
 */
export const navigationError = ref(null)

/** Actions the router errors can trigger. Kept in an object so tests can replace them. */
export const navigationActions = {
  /** A full page load of `to`: picks up a fresh app after a deploy changed the file names. */
  hardNavigate(to) {
    window.location.assign(to)
  },
}

const CHUNK_ERROR =
  /failed to fetch dynamically imported module|error loading dynamically imported module|importing a module script failed|loading (css )?chunk .* failed|unable to preload css/i

/** True when a page's code could not be downloaded (offline, or a stale file name after a deploy). */
export function isChunkLoadError(error) {
  return error?.name === 'ChunkLoadError' || CHUNK_ERROR.test(String(error?.message ?? ''))
}

const CONNECTION_MESSAGE = 'We could not open that page. Check your connection and try again.'
const NEUTRAL_MESSAGE = 'We could not open that page. Please try again.'

/** Register the handlers on a router. */
export function installNavigationErrors(router) {
  router.onError((error, to) => {
    const target = to?.fullPath ?? null
    const previous = navigationError.value
    // The retry of the same page failed again (typically a stale file name after
    // a deploy): a full page load gets the new app, so do that.
    if (previous?.retrying && target && previous.to === target) {
      navigationActions.hardNavigate(target)
      return
    }
    const chunk = isChunkLoadError(error)
    navigationError.value = {
      // The connection hint is only true for download failures; other errors get neutral wording.
      message: chunk ? CONNECTION_MESSAGE : NEUTRAL_MESSAGE,
      to: target,
      chunk,
      retrying: false,
      detail: error?.message ?? '',
    }
  })
  // Any successful navigation clears the message.
  router.afterEach((to, from, failure) => {
    if (!failure) navigationError.value = null
  })
}
