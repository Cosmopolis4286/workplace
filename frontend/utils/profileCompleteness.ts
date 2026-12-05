/**
 * "Completa tu perfil": qué le falta a la cuenta para estar lista. Cada paso
 * dice a dónde ir, así que la pantalla no solo muestra un porcentaje sino la
 * acción siguiente. Es pura (sin red): lo que llega ya lo tiene la sesión.
 */

export type KycState = 'NONE' | 'PENDING' | 'APPROVED' | 'REJECTED'

export type CompletenessAction =
  | { type: 'avatar' }
  | { type: 'section'; section: 'datos' | 'seguridad' | 'perfiles' }
  | { type: 'link'; to: string }

export interface CompletenessStep {
  key: 'avatar' | 'email' | 'phone' | 'location' | 'username' | 'identity'
  label: string
  hint: string
  done: boolean
  action: CompletenessAction
  actionLabel: string
}

export interface CompletenessInput {
  avatar?: string | null
  phone?: string | null
  emailVerified?: boolean
  state?: string | null
  city?: string | null
  username?: string | null
  role?: string
  kycStatus?: KycState | null
}

const filled = (v?: string | null) => Boolean(v && v.trim())

export function profileCompleteness(user: CompletenessInput) {
  const sells = user.role === 'PROFESIONAL'
  const kyc = user.kycStatus ?? 'NONE'

  const steps: CompletenessStep[] = [
    {
      key: 'email',
      label: 'Correo verificado',
      hint: 'Para recibir avisos y recuperar tu cuenta.',
      done: Boolean(user.emailVerified),
      action: { type: 'section', section: 'seguridad' },
      actionLabel: 'Verificar',
    },
    {
      key: 'identity',
      label: 'Identidad verificada',
      hint:
        kyc === 'PENDING'
          ? 'Tu verificación está en revisión.'
          : kyc === 'REJECTED'
            ? 'Tu verificación fue rechazada: envíala de nuevo.'
            : 'Necesaria para pagar montos altos y publicar.',
      // En revisión cuenta como "hecho por tu parte": no hay nada que tocar.
      done: kyc === 'APPROVED' || kyc === 'PENDING',
      action: { type: 'link', to: '/verification' },
      actionLabel: kyc === 'REJECTED' ? 'Reenviar' : 'Verificar',
    },
    {
      key: 'phone',
      label: 'Teléfono',
      hint: 'Los comercios y clientes te contactan por aquí.',
      done: filled(user.phone),
      action: { type: 'section', section: 'datos' },
      actionLabel: 'Agregar',
    },
    {
      key: 'location',
      label: 'Ubicación',
      hint: 'Para mostrarte comercios y servicios cercanos.',
      done: filled(user.state) && filled(user.city),
      action: { type: 'section', section: 'datos' },
      actionLabel: 'Indicar',
    },
    {
      key: 'avatar',
      label: 'Foto de perfil',
      hint: 'Con foto generas más confianza.',
      done: filled(user.avatar),
      action: { type: 'avatar' },
      actionLabel: 'Subir foto',
    },
  ]

  if (sells) {
    steps.push({
      key: 'username',
      label: 'Nombre de usuario',
      hint: 'Activa tu perfil público (@usuario).',
      done: filled(user.username),
      action: { type: 'section', section: 'datos' },
      actionLabel: 'Elegir',
    })
  }

  const doneCount = steps.filter((s) => s.done).length
  return {
    steps,
    pending: steps.filter((s) => !s.done),
    percent: Math.round((doneCount / steps.length) * 100),
    complete: doneCount === steps.length,
  }
}
