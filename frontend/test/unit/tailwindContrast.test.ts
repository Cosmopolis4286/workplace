import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'

// tailwind.a11y.cjs es CommonJS (el paquete es "type": "module").
const require = createRequire(import.meta.url)
const a11y = require('../../tailwind.a11y.cjs') as {
  textColor: Record<string, Record<string, string>>
  placeholderColor: Record<string, Record<string, string>>
  _internals: {
    PALETTE: Record<string, Record<string, string>>
    FIXES: Record<string, { light: Record<string, number>; tint: Record<string, number>; extra?: number[] }>
    lightVars: Record<string, string>
    originalVars: Record<string, string>
    tintVars: Record<string, Record<string, string>>
  }
}
const { PALETTE, FIXES, lightVars, originalVars, tintVars } = a11y._internals

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const ratio = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
const fromRgb = (v: string) => '#' + v.split(' ').map((n) => Number(n).toString(16).padStart(2, '0')).join('')
const tintBackgrounds = (hue: string) => [50, 100, 200].map((n) => PALETTE[hue][n]).filter(Boolean)

describe('tokens de contraste del texto (WCAG AA 4,5:1)', () => {
  const cases = Object.entries(FIXES).flatMap(([hue, spec]) =>
    [...new Set([...Object.keys(spec.light), ...Object.keys(spec.tint), ...(spec.extra ?? [])])].map((shade) => [hue, shade] as const),
  )

  it.each(cases)('%s-%s: el tono de superficie clara pasa sobre blanco', (hue, shade) => {
    const color = fromRgb(lightVars[`--tc-${hue}-${shade}`])
    expect(ratio(color, '#ffffff')).toBeGreaterThanOrEqual(4.5)
  })

  it.each(cases)('%s-%s: sobre sus fondos suaves pasa (con el tono «tint» si lo tiene)', (hue, shade) => {
    const name = `--tc-${hue}-${shade}`
    const color = fromRgb(tintVars[hue]?.[name] ?? lightVars[name])
    // el gris medio también se usa sobre gris -200; los demás tonos, sobre -50/-100
    for (const bg of tintBackgrounds(hue)) expect(ratio(color, bg), `${hue}-${shade} sobre ${bg}`).toBeGreaterThanOrEqual(4.5)
  })

  it.each(cases)('%s-%s: nunca oscurece el tono original de modo oscuro (se restaura tal cual Tailwind)', (hue, shade) => {
    expect(fromRgb(originalVars[`--tc-${hue}-${shade}`])).toBe(PALETTE[hue][shade])
  })

  it('las clases text-* usan la variable con canal alfa (para text-gray-400/50, etc.)', () => {
    expect(a11y.textColor.gray['400']).toBe('rgb(var(--tc-gray-400) / <alpha-value>)')
  })

  it('el placeholder gris también sigue al token', () => {
    expect(a11y.placeholderColor.gray['400']).toBe(a11y.textColor.gray['400'])
  })
})
