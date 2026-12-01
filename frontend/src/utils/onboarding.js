import { FIELD_LABELS } from './profile'

// First-run checklist (card 16). Pure: the screen loads the data and this
// decides the steps, what is done and the progress.
//
// Required for the progress bar:
//   mentor: profile essentials, hourly price, first availability (an OPEN slot
//   that has not started; booked or past slots do not count)
//   mentee: profile essentials
// Not counted (optional): avatar and links, and "Find a mentor" for mentees
// (finding a mentor is a next step, never "done": it must not imply a booking).

/** Profile fields that count as the "essentials". */
export const ESSENTIAL_FIELDS = Object.freeze(['bio', 'skills', 'experience_level'])
/** Nice to have; can be skipped and added later. */
export const OPTIONAL_FIELDS = Object.freeze(['avatar_url', 'links'])

const labels = (fields) => fields.map((field) => FIELD_LABELS[field] ?? field)

/**
 * @param {{role: 'mentor'|'mentee', missing: string[], hasSlots?: boolean}} input
 *   missing = `missing_fields` from GET /api/profile
 * @returns {{steps: object[], done: number, total: number, complete: boolean, optionalMissing: string[]}}
 */
export function buildChecklist({ role, missing = [], hasSlots = false }) {
  const missingEssentials = ESSENTIAL_FIELDS.filter((field) => missing.includes(field))
  const steps = [
    {
      key: 'profile',
      title: 'Profile essentials',
      text:
        role === 'mentor'
          ? 'A short bio, your skills and your experience level, so mentees can judge the fit.'
          : 'Tell mentors what you are working on: a short bio, your skills and your experience level.',
      done: missingEssentials.length === 0,
      todo: labels(missingEssentials),
      to: { name: 'profile-edit' },
      action: 'Edit my profile',
      counted: true,
    },
  ]

  if (role === 'mentor') {
    steps.push(
      {
        key: 'price',
        title: 'Hourly price',
        text: 'Mentees see your price before they book. A price of 0 (free sessions) is allowed. No payment is taken in the app.',
        done: !missing.includes('hourly_price_cents'),
        todo: [],
        to: { name: 'profile-edit' },
        action: 'Set my price',
        counted: true,
      },
      {
        key: 'slots',
        title: 'First availability',
        text: 'Add free times to your agenda. You appear in mentor search once you have a price and at least one open time in the future.',
        done: Boolean(hasSlots),
        todo: [],
        to: { name: 'agenda' },
        action: 'Open my agenda',
        counted: true,
      },
    )
  } else {
    steps.push({
      key: 'discover',
      title: 'Find a mentor',
      text: 'Search mentors by skill and price, and look at their free times. Nothing is booked until you confirm a time.',
      done: false,
      todo: [],
      to: { name: 'mentors' },
      action: 'Find mentors',
      counted: false,
    })
  }

  const counted = steps.filter((step) => step.counted)
  const done = counted.filter((step) => step.done).length
  return {
    steps,
    done,
    total: counted.length,
    complete: done === counted.length,
    optionalMissing: labels(OPTIONAL_FIELDS.filter((field) => missing.includes(field))),
  }
}
