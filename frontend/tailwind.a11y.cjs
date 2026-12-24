/**
 * Contraste de texto (WCAG AA, 4,5:1) con tokens de color.
 *
 * Problema: `text-gray-400` sobre blanco es 2,53:1; `text-orange-600` sobre su
 * fondo suave `bg-orange-100` es 3,11:1, etc. Son más de mil usos, y en modo
 * oscuro o sobre superficies oscuras esos mismos tonos SÍ se leen bien, así
 * que no se pueden reemplazar a ciegas en las plantillas.
 *
 * Solución: las clases `text-<color>-<tono>` listadas abajo usan una variable
 * CSS (`--tc-…`) en vez de un color fijo.
 *   · Por defecto (superficie clara) la variable vale el tono accesible.
 *   · Sobre un fondo suave (`bg-<color>-50/100`) vale uno aún más oscuro.
 *   · En modo oscuro (`.dark`) o sobre una superficie oscura, vuelve al tono
 *     original de Tailwind: ahí ya contrastaba.
 * Las plantillas no cambian: `text-gray-400` sigue siendo `text-gray-400`.
 *
 * Los hex son la paleta por defecto de Tailwind 3 (no se importa de
 * `tailwindcss/colors` porque ese paquete llega dentro del módulo de Nuxt).
 */

// Tonos de texto (400-700) y fondos suaves (50-200) de la paleta por defecto de Tailwind 3.
const PALETTE = {
  gray: { 50: '#f9fafb', 100: '#f3f4f6', 200: '#e5e7eb', 400: '#9ca3af', 500: '#6b7280', 600: '#4b5563' },
  red: { 50: '#fef2f2', 100: '#fee2e2', 500: '#ef4444', 600: '#dc2626', 700: '#b91c1c' },
  orange: { 50: '#fff7ed', 100: '#ffedd5', 500: '#f97316', 600: '#ea580c', 700: '#c2410c' },
  amber: { 50: '#fffbeb', 100: '#fef3c7', 500: '#f59e0b', 600: '#d97706', 700: '#b45309' },
  yellow: { 50: '#fefce8', 100: '#fef9c3', 500: '#eab308', 600: '#ca8a04', 700: '#a16207' },
  lime: { 50: '#f7fee7', 100: '#ecfccb', 500: '#84cc16', 600: '#65a30d', 700: '#4d7c0f' },
  green: { 50: '#f0fdf4', 100: '#dcfce7', 500: '#22c55e', 600: '#16a34a', 700: '#15803d' },
  emerald: { 50: '#ecfdf5', 100: '#d1fae5', 500: '#10b981', 600: '#059669', 700: '#047857' },
  teal: { 50: '#f0fdfa', 100: '#ccfbf1', 500: '#14b8a6', 600: '#0d9488', 700: '#0f766e' },
  cyan: { 50: '#ecfeff', 100: '#cffafe', 500: '#06b6d4', 600: '#0891b2', 700: '#0e7490' },
  sky: { 50: '#f0f9ff', 100: '#e0f2fe', 500: '#0ea5e9', 600: '#0284c7', 700: '#0369a1' },
  blue: { 50: '#eff6ff', 100: '#dbeafe', 500: '#3b82f6', 600: '#2563eb', 700: '#1d4ed8' },
  indigo: { 50: '#eef2ff', 100: '#e0e7ff', 500: '#6366f1', 600: '#4f46e5', 700: '#4338ca' },
  violet: { 50: '#f5f3ff', 100: '#ede9fe', 500: '#8b5cf6', 600: '#7c3aed', 700: '#6d28d9' },
  purple: { 50: '#faf5ff', 100: '#f3e8ff', 500: '#a855f7', 600: '#9333ea', 700: '#7e22ce' },
  pink: { 50: '#fdf2f8', 100: '#fce7f3', 500: '#ec4899', 600: '#db2777', 700: '#be185d' },
  rose: { 50: '#fff1f2', 100: '#ffe4e6', 500: '#f43f5e', 600: '#e11d48', 700: '#be123c' },
}

/**
 * Qué tono usa cada clase `text-<hue>-<tono>` en superficie clara (`light`) y
 * sobre fondo suave `-50/-100` (`tint`). Se calculó contra 4,5:1; ver el
 * cálculo en la descripción del PR. Los tonos que ya pasaban no aparecen.
 */
const FIXES = {
  gray: { light: { 400: 500 }, tint: { 400: 600, 500: 600 }, extra: [500] },
  red: { light: { 500: 600 }, tint: { 500: 700, 600: 700 } },
  orange: { light: { 500: 700, 600: 700 }, tint: {} },
  amber: { light: { 500: 700, 600: 700 }, tint: {} },
  yellow: { light: { 500: 700, 600: 700 }, tint: {} },
  lime: { light: { 500: 700, 600: 700 }, tint: {} },
  green: { light: { 500: 700, 600: 700 }, tint: {} },
  emerald: { light: { 500: 700, 600: 700 }, tint: {} },
  teal: { light: { 500: 700, 600: 700 }, tint: {} },
  cyan: { light: { 500: 700, 600: 700 }, tint: {} },
  sky: { light: { 500: 700, 600: 700 }, tint: {} },
  blue: { light: { 500: 600 }, tint: { 500: 700, 600: 700 } },
  indigo: { light: { 500: 600 }, tint: {} },
  violet: { light: { 500: 600 }, tint: {} },
  purple: { light: { 500: 600 }, tint: {} },
  pink: { light: { 500: 600 }, tint: { 500: 700, 600: 700 } },
  rose: { light: { 500: 600 }, tint: { 500: 700, 600: 700 } },
}

/**
 * Superficies CLARAS dentro del modo oscuro. Hoy el modo oscuro solo oscurece
 * la cabecera, la barra lateral y el fondo; el contenido sigue en tarjetas
 * blancas (en toda la app solo un archivo usa `dark:bg-*`). Sobre ellas el
 * texto necesita los tonos accesibles, no los originales. Se excluye lo que
 * sí declara un fondo propio para modo oscuro.
 */
const LIGHT_SURFACES_IN_DARK = [
  '.bg-white',
  '.card', '.card-premium', '.input-field', '.store-action',
].map((c) => `.dark ${c}:not([class*="dark:bg-"])`)

const GLASS_IN_DARK = [
  '[class~="bg-white/95"]', '[class~="bg-white/90"]', '[class~="bg-white/80"]', '[class~="bg-white/70"]', '[class~="bg-white/60"]',
  '.glass-effect',
].map((c) => `.dark ${c}:not([class*="dark:bg-"])`)

/** Superficies oscuras (también en modo claro): ahí el tono original es el que se lee. */
const DARK_SURFACES = [
  '.dark',
  '.bg-black',
  '.bg-gray-700', '.bg-gray-800', '.bg-gray-900', '.bg-gray-950',
  '.bg-slate-700', '.bg-slate-800', '.bg-slate-900', '.bg-slate-950',
  '.bg-zinc-800', '.bg-zinc-900', '.bg-neutral-800', '.bg-neutral-900',
  '[class*="from-gray-9"]', '[class*="from-gray-8"]', '[class*="from-slate-9"]',
]

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(' ')
const varName = (hue, shade) => `--tc-${hue}-${shade}`

function build() {
  const textColor = {}
  const lightVars = {}
  const originalVars = {}
  const tintVars = {} // 'hue' -> { var: rgb }

  for (const [hue, spec] of Object.entries(FIXES)) {
    const shades = new Set([...Object.keys(spec.light), ...Object.keys(spec.tint), ...(spec.extra || [])])
    for (const shade of shades) {
      const name = varName(hue, shade)
      const original = PALETTE[hue][shade]
      const light = spec.light[shade] ? PALETTE[hue][spec.light[shade]] : original
      lightVars[name] = rgb(light)
      originalVars[name] = rgb(original)
      textColor[hue] = { ...(textColor[hue] || {}), [shade]: `rgb(var(${name}) / <alpha-value>)` }
      if (spec.tint[shade]) (tintVars[hue] ||= {})[name] = rgb(PALETTE[hue][spec.tint[shade]])
    }
  }
  return { textColor, lightVars, originalVars, tintVars }
}

const { textColor, lightVars, originalVars, tintVars } = build()

/** Plugin de Tailwind (forma de función): emite las variables. */
function a11yContrastPlugin({ addBase }) {
  const base = { ':root': lightVars }
  // Fondos suaves de cada tono (y los grises claros para `text-gray-*`).
  for (const [hue, vars] of Object.entries(tintVars)) {
    // Los grises tienen un escalón más (-200) donde el texto gris medio también se queda corto.
    const shades = hue === 'gray' ? [50, 100, 200] : [50, 100]
    base[shades.map((n) => `.bg-${hue}-${n}`).join(', ')] = vars
  }
  // Lo oscuro devuelve los tonos originales…
  base[DARK_SURFACES.join(', ')] = originalVars
  // …salvo las tarjetas claras del modo oscuro, que vuelven a los accesibles.
  base[LIGHT_SURFACES_IN_DARK.join(', ')] = lightVars
  // Vidrio esmerilado: `bg-white/80` sobre el fondo oscuro se mezcla a ~#cdcdd0 (más gris que el
  // blanco), así que necesita el tono fuerte de los grises, como un fondo gris suave.
  base[GLASS_IN_DARK.join(', ')] = { ...lightVars, ...(tintVars.gray || {}) }
  // Y los fondos suaves del modo oscuro: accesibles, más el tono propio de ese fondo.
  for (const hue of Object.keys(FIXES)) {
    const shades = hue === 'gray' ? [50, 100, 200] : [50, 100]
    base[shades.map((n) => `.dark .bg-${hue}-${n}:not([class*="dark:bg-"])`).join(', ')] = { ...lightVars, ...(tintVars[hue] || {}) }
  }
  addBase(base)
}

module.exports = {
  textColor,
  // `placeholder-gray-400` también llega a 2,5:1.
  placeholderColor: { gray: { 400: textColor.gray[400] } },
  plugin: a11yContrastPlugin,
  // Para pruebas.
  _internals: { PALETTE, FIXES, lightVars, originalVars, tintVars },
}
