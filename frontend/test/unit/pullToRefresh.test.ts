import { afterEach, describe, expect, it } from 'vitest'
import { canStartPull, isMostlyVertical, MAX_PULL, pullDistance, TRIGGER_DISTANCE } from '../../utils/pullToRefresh'

afterEach(() => { document.body.innerHTML = '' })

function mount(html: string): HTMLElement {
  document.body.innerHTML = html
  return document.getElementById('t')!
}

describe('pullDistance', () => {
  it('aplica resistencia y no pasa del máximo', () => {
    expect(pullDistance(100)).toBe(50)
    expect(pullDistance(10_000)).toBe(MAX_PULL)
  })
  it('hacia arriba o quieto no estira nada', () => {
    expect(pullDistance(0)).toBe(0)
    expect(pullDistance(-40)).toBe(0)
  })
  it('hace falta jalar más del doble del umbral con el dedo para refrescar', () => {
    expect(pullDistance(TRIGGER_DISTANCE * 2 - 1)).toBeLessThan(TRIGGER_DISTANCE)
    expect(pullDistance(TRIGGER_DISTANCE * 2)).toBeGreaterThanOrEqual(TRIGGER_DISTANCE)
  })
})

describe('isMostlyVertical', () => {
  it('distingue un tirón de un deslizamiento lateral', () => {
    expect(isMostlyVertical(5, 40)).toBe(true)
    expect(isMostlyVertical(40, 5)).toBe(false)
  })
})

describe('canStartPull', () => {
  it('con la página arriba del todo, sobre contenido normal, sí', () => {
    expect(canStartPull(mount('<main><p id="t">hola</p></main>'), 0)).toBe(true)
  })
  it('con la página desplazada, no', () => {
    expect(canStartPull(mount('<p id="t">hola</p>'), 1)).toBe(false)
  })
  it('sobre campos de texto no', () => {
    expect(canStartPull(mount('<input id="t" />'), 0)).toBe(false)
    expect(canStartPull(mount('<textarea id="t"></textarea>'), 0)).toBe(false)
  })
  it('dentro de un modal, un mapa o algo marcado data-no-ptr no', () => {
    expect(canStartPull(mount('<div role="dialog"><p id="t">x</p></div>'), 0)).toBe(false)
    expect(canStartPull(mount('<div aria-modal="true"><p id="t">x</p></div>'), 0)).toBe(false)
    expect(canStartPull(mount('<div class="leaflet-container"><p id="t">x</p></div>'), 0)).toBe(false)
    expect(canStartPull(mount('<div data-no-ptr><p id="t">x</p></div>'), 0)).toBe(false)
  })
  it('dentro de un elemento fijo (barra inferior, cajón) no', () => {
    expect(canStartPull(mount('<nav style="position: fixed"><a id="t">x</a></nav>'), 0)).toBe(false)
  })
  it('dentro de un panel con scroll propio ya desplazado no; arriba del todo sí', () => {
    const el = mount('<div id="box" style="overflow-y: auto"><p id="t">x</p></div>')
    const box = document.getElementById('box')!
    Object.defineProperty(box, 'scrollHeight', { value: 500, configurable: true })
    Object.defineProperty(box, 'clientHeight', { value: 100, configurable: true })
    box.scrollTop = 40
    expect(canStartPull(el, 0)).toBe(false)
    box.scrollTop = 0
    expect(canStartPull(el, 0)).toBe(true)
  })
  it('un objetivo que no es un elemento no rompe', () => {
    expect(canStartPull(null, 0)).toBe(true)
  })
})
