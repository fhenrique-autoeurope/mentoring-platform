// Client-side checks that mirror the API rules, so users see problems before
// submitting. The API stays the source of truth: its 422 errors are shown too.

export const PASSWORD_MIN_LENGTH = 8
/** bcrypt uses only the first 72 bytes; the API rejects longer passwords. */
export const PASSWORD_MAX_BYTES = 72
export const ROLES = ['mentor', 'mentee']
/** Same limit as the API (users.name max:100). */
export const NAME_MAX_LENGTH = 100

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function byteLength(text) {
  return new TextEncoder().encode(String(text ?? '')).length
}

export function isEmail(value) {
  return EMAIL.test(String(value ?? '').trim())
}

export function validateLogin({ email, password }) {
  const errors = {}
  if (!String(email ?? '').trim()) errors.email = 'Enter your email address.'
  else if (!isEmail(email)) errors.email = 'Enter an email address like name@example.com.'
  if (!password) errors.password = 'Enter your password.'
  return errors
}

export function validateRegistration(values, { isValidTimeZone = () => true } = {}) {
  const errors = {}
  const name = String(values.name ?? '').trim()
  if (!name) errors.name = 'Enter your name.'
  else if (name.length > NAME_MAX_LENGTH) errors.name = `Name must be ${NAME_MAX_LENGTH} characters or fewer.`

  if (!String(values.email ?? '').trim()) errors.email = 'Enter your email address.'
  else if (!isEmail(values.email)) errors.email = 'Enter an email address like name@example.com.'

  if (!values.password) errors.password = 'Choose a password.'
  else if (values.password.length < PASSWORD_MIN_LENGTH)
    errors.password = `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`
  else if (byteLength(values.password) > PASSWORD_MAX_BYTES)
    errors.password = `Password is too long. Use at most ${PASSWORD_MAX_BYTES} characters (fewer with accented letters or emoji).`

  if (!values.password_confirmation) errors.password_confirmation = 'Repeat your password.'
  else if (values.password && values.password_confirmation !== values.password)
    errors.password_confirmation = 'The passwords do not match.'

  if (!ROLES.includes(values.role)) errors.role = 'Choose whether you want to join as a mentor or a mentee.'

  if (!values.timezone) errors.timezone = 'Choose your time zone.'
  else if (!isValidTimeZone(values.timezone)) errors.timezone = 'Choose a time zone from the list.'

  return errors
}
