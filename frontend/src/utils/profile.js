// Profile constants and helpers shared by the edit and public views.
// Limits mirror the API (docs/api.md, "Profiles"): see validateProfile().

export const EXPERIENCE_LEVELS = [
  { value: 'junior', label: 'Junior' },
  { value: 'mid', label: 'Mid-level' },
  { value: 'senior', label: 'Senior' },
  { value: 'lead', label: 'Lead / Principal' },
]

export const LIMITS = {
  bio: 2000,
  skills: 20,
  skillLength: 50,
  links: 5,
  linkLabel: 50,
  linkUrl: 255,
  avatarUrl: 2048,
  name: 100,
  /** hourly_price_cents: 0 to 1,000,000 (10,000.00) */
  priceCents: 1000000,
}

/** Labels for `missing_fields` from GET /api/profile. */
export const FIELD_LABELS = {
  name: 'Name',
  bio: 'Bio',
  skills: 'Skills',
  experience_level: 'Experience level',
  links: 'Links',
  avatar_url: 'Avatar',
  hourly_price_cents: 'Hourly price',
  timezone: 'Time zone',
}

export function experienceLabel(value) {
  return EXPERIENCE_LEVELS.find((level) => level.value === value)?.label ?? ''
}

/** Only http(s) URLs are rendered as links or images. */
export function isHttpUrl(value) {
  try {
    const url = new URL(String(value ?? '').trim())
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

/** Avatars must use https:// (the API rejects http). */
export function isHttpsUrl(value) {
  try {
    return new URL(String(value ?? '').trim()).protocol === 'https:'
  } catch {
    return false
  }
}

/**
 * What the owner has not filled in yet, from a public profile payload
 * (GET /api/profile returns this as `missing_fields`).
 */
export function missingFields(profile) {
  if (!profile) return []
  const missing = []
  if (!profile.bio) missing.push('bio')
  if (!profile.skills?.length) missing.push('skills')
  if (!profile.experience_level) missing.push('experience_level')
  if (!profile.links?.length) missing.push('links')
  if (!profile.avatar_url) missing.push('avatar_url')
  if (profile.role === 'mentor' && profile.hourly_price_cents == null) missing.push('hourly_price_cents')
  return missing
}

/** Normalise a typed skill: trimmed, single spaces, lowercase (the API stores lowercase). */
export function normalizeSkill(text) {
  return String(text ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
}

/** Initials for an avatar placeholder: "Ana Maria Silva" -> "AS". */
export function initials(name) {
  const parts = String(name ?? '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  const first = parts[0][0]
  const last = parts.length > 1 ? parts[parts.length - 1][0] : ''
  return `${first}${last}`.toUpperCase()
}

/**
 * Element id for an API error key: "links.0.url" -> "links-0-url".
 * The edit form uses the same ids, so error summary links reach the field.
 */
export function fieldId(key) {
  return String(key).replace(/\./g, '-')
}

/** Readable wording for Laravel messages that name nested keys. */
export function humanizeMessage(message) {
  return String(message ?? '')
    .replace(/links\.(\d+)\.url/g, (_, i) => `link ${Number(i) + 1} URL`)
    .replace(/links\.(\d+)\.label/g, (_, i) => `link ${Number(i) + 1} label`)
    .replace(/skills\.(\d+)/g, (_, i) => `skill ${Number(i) + 1}`)
    .replace(/hourly price cents/gi, 'hourly price')
    .replace(/avatar url/gi, 'avatar URL')
}

/** Client checks before PUT /api/profile. Returns {fieldId: message}. */
export function validateProfile(values, { isMentor }) {
  const errors = {}
  const name = String(values.name ?? '').trim()
  if (!name) errors.name = 'Enter your name.'
  else if (name.length > LIMITS.name) errors.name = `Name must be ${LIMITS.name} characters or fewer.`

  if ((values.bio ?? '').length > LIMITS.bio) errors.bio = `Bio must be ${LIMITS.bio} characters or fewer.`

  if (values.skills.length > LIMITS.skills) errors.skills = `Add at most ${LIMITS.skills} skills.`

  if (values.avatar_url && !isHttpsUrl(values.avatar_url))
    errors.avatar_url = 'Enter a secure image address starting with https://'
  else if ((values.avatar_url ?? '').trim().length > LIMITS.avatarUrl)
    errors.avatar_url = `The image address must be ${LIMITS.avatarUrl} characters or fewer.`

  if (values.links.length > LIMITS.links) errors.links = `Add at most ${LIMITS.links} links.`
  values.links.forEach((link, i) => {
    const label = String(link.label ?? '').trim()
    const url = String(link.url ?? '').trim()
    if (!label && !url) return
    if (!label) errors[`links-${i}-label`] = `Enter a label for link ${i + 1}, e.g. "GitHub".`
    else if (label.length > LIMITS.linkLabel)
      errors[`links-${i}-label`] = `Link ${i + 1} label must be ${LIMITS.linkLabel} characters or fewer.`
    if (!url) errors[`links-${i}-url`] = `Enter the address for link ${i + 1}.`
    else if (!isHttpUrl(url)) errors[`links-${i}-url`] = `Link ${i + 1} must be a full address starting with https://`
    else if (url.length > LIMITS.linkUrl)
      errors[`links-${i}-url`] = `Link ${i + 1} address must be ${LIMITS.linkUrl} characters or fewer.`
  })

  if (isMentor && Number.isNaN(values.hourly_price_cents))
    errors.hourly_price = 'Enter the price as a number, e.g. 45 or 45.50.'
  else if (isMentor && values.hourly_price_cents > LIMITS.priceCents)
    errors.hourly_price = `The hourly price can be at most ${LIMITS.priceCents / 100}.`

  return errors
}
