/**
 * Estado de seguridad de la cuenta, en lenguaje simple: qué está protegido y
 * qué falta, con el sitio donde se arregla cada cosa.
 */
export interface SecurityInput {
  emailVerified?: boolean
  phoneVerified?: boolean
  twoFactorEnabled?: boolean
}

export type SecurityItemId = 'email' | 'phone' | 'twoFactor'

export interface SecurityItem {
  id: SecurityItemId
  label: string
  done: boolean
  /** Por qué importa (se muestra cuando falta). */
  why: string
  /** Dónde se resuelve: ancla dentro de Seguridad o ruta. */
  to: string
  cta: string
}

export type SecurityLevel = 'low' | 'medium' | 'high'

export interface SecurityChecklist {
  items: SecurityItem[]
  done: number
  total: number
  percent: number
  level: SecurityLevel
  headline: string
}

export function buildSecurityChecklist(input: SecurityInput): SecurityChecklist {
  const items: SecurityItem[] = [
    {
      id: 'email',
      label: 'Correo verificado',
      done: input.emailVerified === true,
      why: 'Sin él no podemos avisarte de movimientos raros ni ayudarte a recuperar la cuenta.',
      to: '#email-verification',
      cta: 'Verificar correo',
    },
    {
      id: 'phone',
      label: 'Teléfono verificado',
      done: input.phoneVerified === true,
      why: 'Es otra forma de confirmar que la cuenta es tuya.',
      to: '#phone-verification',
      cta: 'Verificar teléfono',
    },
    {
      id: 'twoFactor',
      label: 'Verificación en dos pasos',
      done: input.twoFactorEnabled === true,
      why: 'Aunque alguien conozca tu contraseña, no puede entrar sin el código de tu teléfono.',
      to: '/settings?activar=2fa',
      cta: 'Activar',
    },
  ]
  const done = items.filter((i) => i.done).length
  const total = items.length
  const level: SecurityLevel = done === total ? 'high' : done >= 2 ? 'medium' : 'low'
  const headline = { high: 'Tu cuenta está bien protegida', medium: 'Protección media', low: 'Protección baja' }[level]
  return { items, done, total, percent: Math.round((done / total) * 100), level, headline }
}

/** Primero lo que falta, en el orden de importancia (2FA antes que teléfono). */
export function pendingFirst(items: SecurityItem[]): SecurityItem[] {
  const weight: Record<SecurityItemId, number> = { twoFactor: 0, email: 1, phone: 2 }
  return [...items].sort((a, b) => Number(a.done) - Number(b.done) || weight[a.id] - weight[b.id])
}
