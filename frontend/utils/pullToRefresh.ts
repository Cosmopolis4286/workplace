/**
 * Lógica pura de «tirar para refrescar» (sin Vue ni eventos): cuándo un gesto
 * puede empezar y cuánto se estira la barra. Va aparte para probarla sin tocar.
 */

/** Distancia (px de barra) a partir de la cual al soltar se refresca. */
export const TRIGGER_DISTANCE = 64
/** Lo máximo que se estira la barra. */
export const MAX_PULL = 96

/** Los dedos recorren mucho más de lo que se estira la barra: resistencia 0,5. */
export function pullDistance(fingerDelta: number): number {
  if (fingerDelta <= 0) return 0
  return Math.min(MAX_PULL, fingerDelta * 0.5)
}

/**
 * Elementos donde jalar hacia abajo significa otra cosa: escribir, mover un
 * mapa, cerrar un modal o un cajón, o un contenedor que se desplaza solo.
 */
const BLOCKING = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="dialog"], [aria-modal="true"], [data-no-ptr], .leaflet-container'

function scrollsVertically(el: Element): boolean {
  const { overflowY } = getComputedStyle(el)
  return (overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight > el.clientHeight
}

/**
 * ¿Puede empezar un «tirar para refrescar» con un dedo puesto sobre `target`?
 * Solo si la página está arriba del todo y el dedo no está dentro de algo que
 * tenga su propio gesto o su propio scroll (modal, mapa, campo de texto, panel
 * desplazado) ni de un elemento fijo (barra inferior, cajón del menú).
 */
export function canStartPull(target: EventTarget | null, pageScrollY: number): boolean {
  if (pageScrollY > 0) return false
  let el = target instanceof Element ? target : null
  while (el && el !== document.documentElement) {
    if (el.matches(BLOCKING)) return false
    if (el !== document.body) {
      if (getComputedStyle(el).position === 'fixed') return false
      if (scrollsVertically(el) && el.scrollTop > 0) return false
    }
    el = el.parentElement
  }
  return true
}

/** ¿El movimiento es más vertical que horizontal? (un deslizamiento lateral no es un tirón) */
export function isMostlyVertical(dx: number, dy: number): boolean {
  return Math.abs(dy) > Math.abs(dx)
}
