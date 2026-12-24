/**
 * Vibración suave en la app nativa (@capacitor/haptics). En el navegador y
 * en dispositivos sin vibrador no hace nada, y se puede apagar en
 * Configuración → Este dispositivo.
 */
import { Capacitor } from '@capacitor/core'

export type HapticKind = 'tap' | 'select' | 'success' | 'warning' | 'error'

export type HapticCall =
  | { method: 'impact'; style: 'LIGHT' | 'MEDIUM' }
  | { method: 'notification'; type: 'SUCCESS' | 'WARNING' | 'ERROR' }

const CALLS: Record<HapticKind, HapticCall> = {
  tap: { method: 'impact', style: 'LIGHT' },
  select: { method: 'impact', style: 'MEDIUM' },
  success: { method: 'notification', type: 'SUCCESS' },
  warning: { method: 'notification', type: 'WARNING' },
  error: { method: 'notification', type: 'ERROR' },
}

export function hapticCall(kind: HapticKind): HapticCall {
  return CALLS[kind]
}

const STORAGE_KEY = 'haptics.enabled'

/** Por defecto encendida: solo se apaga si la persona lo decidió. */
export function isHapticsEnabled(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'false'
  } catch {
    return true
  }
}

export function setHapticsEnabled(on: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, on ? 'true' : 'false')
  } catch {
    /* sin storage: no se recuerda */
  }
}

function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Vibra según el tipo de evento. Nunca lanza: un fallo de vibración no debe romper la pantalla. */
export async function haptic(kind: HapticKind): Promise<void> {
  if (!Capacitor.isNativePlatform() || !isHapticsEnabled() || prefersReducedMotion()) return
  try {
    const { Haptics, ImpactStyle, NotificationType } = await import('@capacitor/haptics')
    const call = hapticCall(kind)
    if (call.method === 'impact') await Haptics.impact({ style: ImpactStyle[call.style === 'LIGHT' ? 'Light' : 'Medium'] })
    else await Haptics.notification({ type: NotificationType[call.type === 'SUCCESS' ? 'Success' : call.type === 'WARNING' ? 'Warning' : 'Error'] })
  } catch {
    /* sin vibrador o sin plugin */
  }
}
