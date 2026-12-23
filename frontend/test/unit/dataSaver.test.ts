import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isDataSaverActive, parseMode, saverReason, saverThumbWidth, scaleInterval } from '../../utils/dataSaver'
import { startAdaptiveInterval } from '../../utils/adaptiveInterval'
import { thumbQuery } from '../../utils/assetThumb'

describe('parseMode', () => {
  it('acepta los modos conocidos y cae a auto con cualquier otra cosa', () => {
    for (const m of ['auto', 'cellular', 'on', 'off']) expect(parseMode(m)).toBe(m)
    for (const bad of [null, undefined, '', 'ON', 'si', 5, {}]) expect(parseMode(bad)).toBe('auto')
  })
})

describe('isDataSaverActive / saverReason', () => {
  it('off nunca ahorra, on siempre', () => {
    expect(isDataSaverActive('off', { saveData: true, effectiveType: '2g' })).toBe(false)
    expect(isDataSaverActive('on', null)).toBe(true)
    expect(saverReason('on', null)).toBe('forced')
  })

  it('auto se activa con el ahorro del sistema o con red 2G o peor', () => {
    expect(saverReason('auto', { saveData: true })).toBe('system')
    expect(saverReason('auto', { effectiveType: 'slow-2g' })).toBe('slow')
    expect(saverReason('auto', { effectiveType: '2g' })).toBe('slow')
  })

  it('auto no se activa con 3G/4G, con Wi-Fi ni sin información de red', () => {
    expect(isDataSaverActive('auto', { effectiveType: '3g' })).toBe(false)
    expect(isDataSaverActive('auto', { effectiveType: '4g', type: 'cellular' })).toBe(false)
    expect(isDataSaverActive('auto', { saveData: false })).toBe(false)
    expect(isDataSaverActive('auto', null)).toBe(false)
    expect(isDataSaverActive('auto', undefined)).toBe(false)
  })

  it('cellular suma los datos móviles a lo de auto', () => {
    expect(saverReason('cellular', { type: 'cellular' })).toBe('cellular')
    expect(isDataSaverActive('cellular', { type: 'wifi' })).toBe(false)
    expect(isDataSaverActive('cellular', { type: 'wifi', saveData: true })).toBe(true)
    expect(isDataSaverActive('cellular', null)).toBe(false)
  })
})

describe('saverThumbWidth', () => {
  it('baja un escalón y pide miniatura a lo que iba en original', () => {
    expect(saverThumbWidth(undefined)).toBe(640)
    expect(saverThumbWidth(960)).toBe(640)
    expect(saverThumbWidth(640)).toBe(320)
  })
  it('no toca los avatares ni las miniaturas ya chicas', () => {
    expect(saverThumbWidth(320)).toBe(320)
    expect(saverThumbWidth(160)).toBe(160)
    expect(saverThumbWidth(96)).toBe(96)
  })
  it('el resultado es una URL con ?w= solo para uploads de imagen', () => {
    expect(thumbQuery('/uploads/posts/x.jpg', saverThumbWidth(undefined))).toBe('?w=640')
    expect(thumbQuery('/uploads/posts/x.gif', saverThumbWidth(undefined))).toBe('')
    expect(thumbQuery('/otra/x.jpg', saverThumbWidth(undefined))).toBe('')
  })
})

describe('scaleInterval', () => {
  it('espacia cuatro veces solo con el ahorro activo', () => {
    expect(scaleInterval(60_000, true)).toBe(240_000)
    expect(scaleInterval(60_000, false)).toBe(60_000)
  })
})

describe('startAdaptiveInterval', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('corre cada período y se detiene', () => {
    const task = vi.fn()
    const stop = startAdaptiveInterval(task, 1000, () => 1)
    vi.advanceTimersByTime(3500)
    expect(task).toHaveBeenCalledTimes(3)
    stop()
    vi.advanceTimersByTime(10_000)
    expect(task).toHaveBeenCalledTimes(3)
  })

  it('un cambio del factor se nota en la siguiente vuelta, sin reiniciar', () => {
    const task = vi.fn()
    let factor = 1
    startAdaptiveInterval(task, 1000, () => factor)
    vi.advanceTimersByTime(1000)
    expect(task).toHaveBeenCalledTimes(1) // la siguiente ya quedó para 1 s después
    factor = 4
    vi.advanceTimersByTime(1000)
    expect(task).toHaveBeenCalledTimes(2) // y esa vuelta reprograma a 4 s
    vi.advanceTimersByTime(3999)
    expect(task).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(1)
    expect(task).toHaveBeenCalledTimes(3)
  })

  it('un error de la tarea no corta el ciclo', () => {
    const task = vi.fn().mockImplementationOnce(() => { throw new Error('x') })
    startAdaptiveInterval(task, 1000, () => 1)
    expect(() => vi.advanceTimersByTime(1000)).toThrow()
    vi.advanceTimersByTime(1000)
    expect(task).toHaveBeenCalledTimes(2)
  })

  it('un factor menor a 1 se trata como 1', () => {
    const task = vi.fn()
    startAdaptiveInterval(task, 1000, () => 0)
    vi.advanceTimersByTime(1000)
    expect(task).toHaveBeenCalledTimes(1)
  })
})
