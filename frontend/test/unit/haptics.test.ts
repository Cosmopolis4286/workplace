import { afterEach, describe, expect, it, vi } from 'vitest'

const isNative = vi.fn(() => false)
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => isNative() } }))
const impact = vi.fn()
const notification = vi.fn()
vi.mock('@capacitor/haptics', () => ({
  Haptics: { impact, notification },
  ImpactStyle: { Light: 'LIGHT_', Medium: 'MEDIUM_' },
  NotificationType: { Success: 'S_', Warning: 'W_', Error: 'E_' },
}))

import { haptic, hapticCall, isHapticsEnabled, setHapticsEnabled } from '../../utils/haptics'
import { activePageRefresh, registerPageRefresh } from '../../composables/ui/usePageRefresh'

afterEach(() => { isNative.mockReturnValue(false); impact.mockClear(); notification.mockClear(); localStorage.clear() })

describe('hapticCall', () => {
  it('cada evento tiene su vibración', () => {
    expect(hapticCall('tap')).toEqual({ method: 'impact', style: 'LIGHT' })
    expect(hapticCall('select')).toEqual({ method: 'impact', style: 'MEDIUM' })
    expect(hapticCall('success')).toEqual({ method: 'notification', type: 'SUCCESS' })
    expect(hapticCall('error')).toEqual({ method: 'notification', type: 'ERROR' })
  })
})

describe('haptic', () => {
  it('en el navegador no hace nada', async () => {
    await haptic('success')
    expect(impact).not.toHaveBeenCalled()
    expect(notification).not.toHaveBeenCalled()
  })
  it('en la app nativa vibra según el tipo', async () => {
    isNative.mockReturnValue(true)
    await haptic('tap')
    expect(impact).toHaveBeenCalledWith({ style: 'LIGHT_' })
    await haptic('error')
    expect(notification).toHaveBeenCalledWith({ type: 'E_' })
  })
  it('si la persona la apagó, no vibra aunque sea nativa', async () => {
    isNative.mockReturnValue(true)
    setHapticsEnabled(false)
    expect(isHapticsEnabled()).toBe(false)
    await haptic('success')
    expect(notification).not.toHaveBeenCalled()
    setHapticsEnabled(true)
    await haptic('success')
    expect(notification).toHaveBeenCalledTimes(1)
  })
  it('por defecto está encendida', () => {
    expect(isHapticsEnabled()).toBe(true)
  })
  it('un fallo del plugin no rompe quien la llama', async () => {
    isNative.mockReturnValue(true)
    impact.mockRejectedValueOnce(new Error('sin vibrador'))
    await expect(haptic('tap')).resolves.toBeUndefined()
  })
})

describe('registro de pantallas que se pueden refrescar', () => {
  it('sin pantallas registradas no hay nada que refrescar', () => {
    expect(activePageRefresh.value).toBeNull()
  })
  it('manda la última registrada y al quitarla vuelve la anterior', () => {
    const a = vi.fn(); const b = vi.fn()
    const offA = registerPageRefresh(a)
    const offB = registerPageRefresh(b)
    expect(activePageRefresh.value).toBe(b)
    offB()
    expect(activePageRefresh.value).toBe(a)
    offA()
    expect(activePageRefresh.value).toBeNull()
  })
})
