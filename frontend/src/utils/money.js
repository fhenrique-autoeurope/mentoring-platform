// Prices come from the API as integer cents plus a currency code
// (`hourly_price_cents: 4500, currency: "EUR"`). Never use floats for money
// outside these helpers.

/** "€45.00" (format depends on the locale). Empty string when there is no price. */
export function formatPrice(cents, currency = 'EUR', { locale } = {}) {
  if (cents === null || cents === undefined || cents === '' || !Number.isFinite(Number(cents))) return ''
  return new Intl.NumberFormat(locale, { style: 'currency', currency: currency || 'EUR' }).format(Number(cents) / 100)
}

/** Cents to the text shown in a price input: 4550 -> "45.50", null -> "". */
export function centsToInput(cents) {
  if (cents === null || cents === undefined || !Number.isFinite(Number(cents))) return ''
  return (Number(cents) / 100).toFixed(2)
}

/**
 * Price input text to integer cents. Accepts "45", "45.5", "45,50", " 45.50 ".
 * Returns null for an empty input and NaN for anything that is not a
 * non-negative amount with at most 2 decimals.
 */
export function inputToCents(text) {
  const value = String(text ?? '').trim().replace(',', '.')
  if (value === '') return null
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return Number.NaN
  const [whole, fraction = ''] = value.split('.')
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
}
