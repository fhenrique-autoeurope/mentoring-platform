import { describe, expect, it } from 'vitest'
import { centsToInput, formatPrice, inputToCents } from './money'
import {
  fieldId,
  humanizeMessage,
  initials,
  isHttpUrl,
  isHttpsUrl,
  missingFields,
  normalizeSkill,
  validateProfile,
} from './profile'

describe('money', () => {
  it('formats integer cents with the currency', () => {
    expect(formatPrice(4550, 'EUR', { locale: 'en-GB' })).toBe('€45.50')
    expect(formatPrice(0, 'EUR', { locale: 'en-GB' })).toBe('€0.00')
    expect(formatPrice(null, 'EUR')).toBe('')
  })

  it('converts between cents and the input text without float errors', () => {
    expect(centsToInput(4550)).toBe('45.50')
    expect(centsToInput(null)).toBe('')
    expect(inputToCents('45')).toBe(4500)
    expect(inputToCents('45.5')).toBe(4550)
    expect(inputToCents(' 45,50 ')).toBe(4550)
    expect(inputToCents('0.29')).toBe(29) // 0.29 * 100 = 28.999… with floats
    expect(inputToCents('')).toBeNull()
    expect(inputToCents('45.555')).toBeNaN()
    expect(inputToCents('-5')).toBeNaN()
    expect(inputToCents('abc')).toBeNaN()
  })
})

describe('profile helpers', () => {
  it('checks URLs', () => {
    expect(isHttpUrl('https://github.com/x')).toBe(true)
    expect(isHttpUrl('http://example.com')).toBe(true)
    expect(isHttpUrl('javascript:alert(1)')).toBe(false)
    expect(isHttpUrl('github.com/x')).toBe(false)
    expect(isHttpsUrl('https://a.example/p.png')).toBe(true)
    expect(isHttpsUrl('http://a.example/p.png')).toBe(false)
  })

  it('normalises skills like the API (lowercase, trimmed)', () => {
    expect(normalizeSkill('  Career   Growth ')).toBe('career growth')
  })

  it('maps API error keys to element ids and readable text', () => {
    expect(fieldId('links.0.url')).toBe('links-0-url')
    expect(humanizeMessage('The links.1.url field must be a valid URL.')).toBe('The link 2 URL field must be a valid URL.')
    expect(humanizeMessage('The hourly price cents field must be an integer.')).toBe('The hourly price field must be an integer.')
  })

  it('makes initials', () => {
    expect(initials('Ana Maria Silva')).toBe('AS')
    expect(initials('ana')).toBe('A')
    expect(initials('')).toBe('?')
  })

  it('lists missing fields like the API', () => {
    expect(missingFields({ role: 'mentor', skills: [], links: [] })).toEqual([
      'bio', 'skills', 'experience_level', 'links', 'avatar_url', 'hourly_price_cents',
    ])
    expect(missingFields({ role: 'mentee', bio: 'x', skills: ['a'], experience_level: 'mid', links: [{}], avatar_url: 'https://a' })).toEqual([])
  })

  it('validates the profile form', () => {
    const base = { name: 'Ana', bio: '', skills: [], links: [], avatar_url: '', hourly_price_cents: null }
    expect(validateProfile(base, { isMentor: true })).toEqual({})
    const errors = validateProfile(
      {
        ...base,
        name: ' ',
        bio: 'x'.repeat(2001),
        avatar_url: 'http://a.example/p.png',
        links: [{ label: '', url: 'nope' }, { label: '', url: '' }],
        hourly_price_cents: Number.NaN,
      },
      { isMentor: true },
    )
    expect(Object.keys(errors).sort()).toEqual(['avatar_url', 'bio', 'hourly_price', 'links-0-label', 'links-0-url', 'name'])
    expect(validateProfile({ ...base, hourly_price_cents: 1000001 }, { isMentor: true }).hourly_price).toMatch(/at most/)
    expect(validateProfile({ ...base, links: [{ label: 'x'.repeat(51), url: 'https://a.example' }] }, { isMentor: false })).toHaveProperty('links-0-label')
    // Mentees have no price field.
    expect(validateProfile({ ...base, hourly_price_cents: Number.NaN }, { isMentor: false })).toEqual({})
  })
})
