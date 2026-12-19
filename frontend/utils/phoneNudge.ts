/** Cuánto tarda en volver a aparecer el aviso después de descartarlo. */
export const PHONE_NUDGE_SNOOZE_DAYS = 7
const DAY_MS = 24 * 60 * 60 * 1000

export interface PhoneNudgeInput {
  /** El servidor tiene la verificación habilitada (SMS configurado). */
  available: boolean
  /** El usuario ya verificó su teléfono. */
  verified: boolean
  /** Cuándo descartó el aviso la última vez (ms), si lo hizo. */
  dismissedAt: number | null
  now?: number
}

/** Mostrar el aviso solo si se puede verificar, no está verificado y no se descartó hace poco. */
export function shouldShowPhoneNudge({ available, verified, dismissedAt, now = Date.now() }: PhoneNudgeInput): boolean {
  if (!available || verified) return false
  if (dismissedAt === null) return true
  return now - dismissedAt >= PHONE_NUDGE_SNOOZE_DAYS * DAY_MS
}
