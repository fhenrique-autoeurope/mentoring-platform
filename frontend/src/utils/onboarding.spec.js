import { describe, expect, it } from 'vitest'
import { buildChecklist } from './onboarding'

const ALL = ['bio', 'skills', 'experience_level', 'links', 'avatar_url']

describe('buildChecklist (mentor)', () => {
  it('starts with nothing done and lists what is missing', () => {
    const c = buildChecklist({ role: 'mentor', missing: [...ALL, 'hourly_price_cents'], hasSlots: false })
    expect(c.steps.map((s) => s.key)).toEqual(['profile', 'price', 'slots'])
    expect(c.steps.map((s) => s.done)).toEqual([false, false, false])
    expect(c.steps[0].todo).toEqual(['Bio', 'Skills', 'Experience level'])
    expect(c).toMatchObject({ done: 0, total: 3, complete: false })
    expect(c.optionalMissing).toEqual(['Avatar', 'Links'])
  })

  it('counts each step as it is finished', () => {
    const profileDone = buildChecklist({ role: 'mentor', missing: ['links', 'avatar_url', 'hourly_price_cents'] })
    expect(profileDone.done).toBe(1)
    const priceDone = buildChecklist({ role: 'mentor', missing: ['links'], hasSlots: false })
    expect(priceDone.steps.map((s) => s.done)).toEqual([true, true, false])
    expect(priceDone.done).toBe(2)
  })

  it('is complete with essentials, a price and a slot, even with optional fields missing', () => {
    const c = buildChecklist({ role: 'mentor', missing: ['links', 'avatar_url'], hasSlots: true })
    expect(c).toMatchObject({ done: 3, total: 3, complete: true })
    expect(c.optionalMissing).toEqual(['Avatar', 'Links'])
  })

  it('treats a free price (0) as set, since the API does not list it as missing', () => {
    const c = buildChecklist({ role: 'mentor', missing: [], hasSlots: true })
    expect(c.steps[1].done).toBe(true)
    expect(c.optionalMissing).toEqual([])
  })

  it('links each step to where it is done', () => {
    const c = buildChecklist({ role: 'mentor', missing: [] })
    expect(c.steps.map((s) => s.to.name)).toEqual(['profile-edit', 'profile-edit', 'agenda'])
  })
})

describe('buildChecklist (mentee)', () => {
  it('has the essentials as the only counted step and discovery as a next step that is never done', () => {
    const start = buildChecklist({ role: 'mentee', missing: ['bio', 'skills', 'experience_level', 'links', 'avatar_url'] })
    expect(start.steps.map((s) => s.key)).toEqual(['profile', 'discover'])
    expect(start).toMatchObject({ done: 0, total: 1, complete: false })
    const finished = buildChecklist({ role: 'mentee', missing: ['links'] })
    expect(finished).toMatchObject({ done: 1, total: 1, complete: true })
    expect(finished.steps[1]).toMatchObject({ done: false, counted: false })
    expect(finished.steps[1].to.name).toBe('mentors')
  })

  it('does not ask a mentee for a price or slots', () => {
    const c = buildChecklist({ role: 'mentee', missing: ['hourly_price_cents'], hasSlots: false })
    expect(c.steps.some((s) => s.key === 'price' || s.key === 'slots')).toBe(false)
    expect(c.complete).toBe(true)
  })
})
