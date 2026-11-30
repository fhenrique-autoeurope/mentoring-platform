import { describe, expect, it } from 'vitest'
import { isEmail, validateLogin, validateRegistration } from './validation'
import { useFormErrors } from '../composables/useFormErrors'
import { ApiError } from '../api/client'
import { isValidTimeZone } from './datetime'

const valid = {
  role: 'mentee',
  name: 'Bea',
  email: 'bea@example.com',
  password: 'password1',
  password_confirmation: 'password1',
  timezone: 'Europe/Lisbon',
}

describe('validation', () => {
  it('checks email format', () => {
    expect(isEmail('a@b.co')).toBe(true)
    expect(isEmail(' a@b.co ')).toBe(true)
    expect(isEmail('a@b')).toBe(false)
    expect(isEmail('')).toBe(false)
  })

  it('validates login', () => {
    expect(validateLogin({ email: '', password: '' })).toEqual({
      email: 'Enter your email address.',
      password: 'Enter your password.',
    })
    expect(validateLogin({ email: 'a@b.co', password: 'x' })).toEqual({})
  })

  it('accepts a valid registration', () => {
    expect(validateRegistration(valid, { isValidTimeZone })).toEqual({})
  })

  it('requires a role, matching passwords of 8+ characters and a valid zone', () => {
    const errors = validateRegistration(
      { ...valid, role: 'admin', password: 'short', password_confirmation: 'other', timezone: 'Mars/X' },
      { isValidTimeZone },
    )
    expect(Object.keys(errors).sort()).toEqual(['password', 'password_confirmation', 'role', 'timezone'])
    expect(errors.password).toMatch(/at least 8/)
    expect(errors.password_confirmation).toMatch(/do not match/)
  })

  it('limits passwords to 72 bytes, like the API (bcrypt)', () => {
    const ok = 'a'.repeat(72)
    expect(validateRegistration({ ...valid, password: ok, password_confirmation: ok }).password).toBeUndefined()
    const long = 'a'.repeat(73)
    expect(validateRegistration({ ...valid, password: long, password_confirmation: long }).password).toMatch(/too long/)
    // 37 two-byte characters = 74 bytes, although only 37 characters.
    const accented = 'é'.repeat(37)
    expect(validateRegistration({ ...valid, password: accented, password_confirmation: accented }).password).toMatch(/too long/)
  })

  it('accepts legacy IANA zone names that browsers report', () => {
    expect(validateRegistration({ ...valid, timezone: 'Asia/Calcutta' }, { isValidTimeZone })).toEqual({})
  })

  it('limits the name to 100 characters, like the API', () => {
    expect(validateRegistration({ ...valid, name: 'a'.repeat(100) }).name).toBeUndefined()
    expect(validateRegistration({ ...valid, name: 'a'.repeat(101) }).name).toBe('Name must be 100 characters or fewer.')
  })

  it('treats a whitespace-only name as missing', () => {
    expect(validateRegistration({ ...valid, name: '   ' }).name).toBe('Enter your name.')
  })
})

describe('useFormErrors', () => {
  it('orders the summary by field order', () => {
    const form = useFormErrors(['name', 'email'])
    form.set({ email: 'bad email', name: 'no name', extra: ['x'] })
    expect(form.summary.value.map((i) => i.field)).toEqual(['name', 'email', 'extra'])
    expect(form.errors.extra).toBe('x')
  })

  it('maps API validation errors to fields, other errors to a general message', () => {
    const form = useFormErrors()
    form.setFromApi(new ApiError('Invalid', { status: 422, errors: { email: ['Taken.'] } }))
    expect(form.errors.email).toBe('Taken.')
    expect(form.general.value).toBe('')

    form.setFromApi(new ApiError('Too many attempts.', { status: 429 }))
    expect(form.errors.email).toBeUndefined()
    expect(form.general.value).toBe('Too many attempts.')
    expect(form.hasErrors.value).toBe(true)

    form.clear()
    expect(form.hasErrors.value).toBe(false)
  })
})
