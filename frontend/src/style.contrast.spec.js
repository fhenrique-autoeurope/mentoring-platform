import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// Guards the colour palette in src/style.css: text pairs must reach 4.5:1
// (WCAG AA), control outlines and the focus ring 3:1, in light and dark mode.

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'style.css'), 'utf8')

function tokens(block) {
  return Object.fromEntries([...block.matchAll(/--([a-z-]+):\s*(#[0-9a-fA-F]{3,6}|rgba?\([^)]*\))/g)].map((m) => [m[1], m[2]]))
}

const rootBlock = css.match(/:root\s*\{([\s\S]*?)\n\}/)[1]
const darkBlock = css.match(/prefers-color-scheme: dark\)\s*\{\s*:root\s*\{([\s\S]*?)\n  \}/)[1]
const light = tokens(rootBlock)
const dark = { ...light, ...tokens(darkBlock) }

function rgba(color) {
  if (color.startsWith('#')) {
    const hex = color.length === 4 ? [...color.slice(1)].map((c) => c + c).join('') : color.slice(1)
    return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)).concat(1)
  }
  const parts = color.match(/rgba?\(([^)]*)\)/)[1].split(',').map(Number)
  return [parts[0], parts[1], parts[2], parts[3] ?? 1]
}

const over = (fg, bg) => [0, 1, 2].map((i) => fg[i] * fg[3] + bg[i] * (1 - fg[3])).concat(1)

function luminance([r, g, b]) {
  const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}

function contrast(palette, fgName, bgName) {
  const page = rgba(palette.bg)
  const back = over(rgba(palette[bgName]), page)
  const fore = over(rgba(palette[fgName]), back)
  const [hi, lo] = [luminance(fore), luminance(back)].sort((a, b) => b - a)
  return (hi + 0.05) / (lo + 0.05)
}

const TEXT_PAIRS = [
  ['text', 'bg'], ['text-h', 'bg'], ['text', 'surface'], ['muted', 'bg'], ['muted', 'surface'],
  ['accent', 'bg'], ['accent', 'surface'], ['accent', 'accent-bg'], ['accent-text', 'accent'],
  ['danger', 'danger-bg'], ['warning', 'warning-bg'], ['success', 'success-bg'], ['danger', 'bg'],
]
const NON_TEXT_PAIRS = [['focus', 'bg'], ['control-border', 'bg'], ['control-border', 'surface']]

describe.each([['light', light], ['dark', dark]])('%s palette', (mode, palette) => {
  it.each(TEXT_PAIRS)('%s on %s reaches 4.5:1', (fg, bg) => {
    expect(contrast(palette, fg, bg)).toBeGreaterThanOrEqual(4.5)
  })

  it.each(NON_TEXT_PAIRS)('%s on %s reaches 3:1', (fg, bg) => {
    expect(contrast(palette, fg, bg)).toBeGreaterThanOrEqual(3)
  })
})

describe('form controls', () => {
  it('use the control border, not the faint card border', () => {
    const rule = css.match(/input:not\(\[type='checkbox'\], \[type='radio'\]\),\s*select,\s*textarea\s*\{([\s\S]*?)\}/)[1]
    expect(rule).toContain('border: 1px solid var(--control-border)')
  })
})
