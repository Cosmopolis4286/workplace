// Módulos que la cuenta no tiene (por plan o por rubro) y su solicitud al admin.
// Aparte del componente para poder probar los textos y los plazos.

export type LockReason = 'PLAN' | 'RUBRO'

export interface LockedModule {
  module: string
  reason: LockReason
  requestedAt: string | null
}

// Mismo plazo que el backend (MODULE_REQUEST_COOLDOWN_DAYS): antes de eso, pedir
// de nuevo no avisa otra vez a los admins.
export const REQUEST_COOLDOWN_DAYS = 7

export function lockReasonText(reason: LockReason): string {
  return reason === 'PLAN'
    ? 'Tu plan no lo incluye.'
    : 'Tu rubro no lo permite.'
}

export function lockHelpText(reason: LockReason): string {
  return reason === 'PLAN'
    ? 'Puedes cambiar de plan o pedir a un administrador que lo active.'
    : 'Tu plan sí lo trae, pero la categoría de tu cuenta no. Un administrador puede ampliarla.'
}

export type RequestState =
  | { kind: 'none' }
  | { kind: 'waiting'; since: Date }
  | { kind: 'retry'; since: Date }

/** ¿Ya lo pidió y sigue esperando, o ya pasó el plazo para insistir? */
export function requestState(requestedAt: string | null, now = new Date()): RequestState {
  if (!requestedAt) return { kind: 'none' }
  const since = new Date(requestedAt)
  if (Number.isNaN(since.getTime())) return { kind: 'none' }
  const days = (now.getTime() - since.getTime()) / 86_400_000
  return days < REQUEST_COOLDOWN_DAYS ? { kind: 'waiting', since } : { kind: 'retry', since }
}

/** El módulo que se vino a buscar (?module=) primero; el resto por nombre. */
export function sortLocked(list: LockedModule[], focus: string | null, labels: Record<string, string>): LockedModule[] {
  const name = (m: string) => labels[m] ?? m
  return [...list].sort((a, b) => {
    if (focus) {
      if (a.module === focus) return -1
      if (b.module === focus) return 1
    }
    return name(a.module).localeCompare(name(b.module), 'es')
  })
}
