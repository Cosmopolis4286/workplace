import type { ThumbWidth } from './assetThumb'

/**
 * Modo ahorro de datos. Muchos usuarios están con datos móviles caros o lentos:
 * - auto: se activa solo si el sistema tiene el ahorro de datos encendido
 *   (Save-Data) o la red reportada es 2G o peor
 * - cellular: además, cuando la conexión es de datos móviles (no Wi-Fi)
 * - on / off: forzado por el usuario
 *
 * Qué hace cuando está activo: pide las fotos en una miniatura más chica (el
 * backend las reduce a WebP) y espaciar las actualizaciones en segundo plano.
 * No toca lo que el usuario hace activamente (chats, entregas en curso).
 */
export type DataSaverMode = 'auto' | 'cellular' | 'on' | 'off'

export const DATA_SAVER_MODES: DataSaverMode[] = ['auto', 'cellular', 'on', 'off']

/** Lo que reporta `navigator.connection` (Chromium / WebView de Android). */
export interface ConnectionInfo {
  saveData?: boolean
  effectiveType?: string
  type?: string
}

export type SaverReason = 'forced' | 'system' | 'slow' | 'cellular'

export function parseMode(raw: unknown): DataSaverMode {
  return DATA_SAVER_MODES.includes(raw as DataSaverMode) ? (raw as DataSaverMode) : 'auto'
}

export function saverReason(mode: DataSaverMode, conn: ConnectionInfo | null | undefined): SaverReason | null {
  if (mode === 'off') return null
  if (mode === 'on') return 'forced'
  if (conn?.saveData === true) return 'system'
  if (conn?.effectiveType === 'slow-2g' || conn?.effectiveType === '2g') return 'slow'
  if (mode === 'cellular' && conn?.type === 'cellular') return 'cellular'
  return null
}

export function isDataSaverActive(mode: DataSaverMode, conn: ConnectionInfo | null | undefined): boolean {
  return saverReason(mode, conn) !== null
}

/** Un escalón menos de resolución; una foto sin ancho (el original) baja a 640. */
const STEP_DOWN: Record<ThumbWidth, ThumbWidth> = { 96: 96, 160: 160, 320: 320, 640: 320, 960: 640 }

export function saverThumbWidth(requested: ThumbWidth | undefined): ThumbWidth {
  return requested ? STEP_DOWN[requested] : 640
}

/** Actualizaciones en segundo plano: cuatro veces más espaciadas. */
export const SAVER_INTERVAL_FACTOR = 4

export function scaleInterval(ms: number, saver: boolean): number {
  return saver ? ms * SAVER_INTERVAL_FACTOR : ms
}
