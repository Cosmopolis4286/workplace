/**
 * Lo que otras personas pueden ver de la cuenta, en filas para la pantalla de
 * Privacidad. Solo describe: cada fila dice dónde se cambia.
 */
export interface PrivacyInput {
  firstName?: string
  lastName?: string
  avatar?: string | null
  username?: string | null
  /** Solo quien tiene tienda. */
  store?: { isPublic?: boolean; showPublicContact?: boolean } | null
  /** Ajuste global del administrador (store.publicContact). */
  globalPublicContact?: boolean
}

export interface PrivacyRow {
  id: 'name' | 'photo' | 'profile' | 'store' | 'storeContact'
  label: string
  value: string
  /** true = visible para otros; false = oculto; null = no aplica un estado. */
  visible: boolean | null
  note?: string
  action?: { to: string; label: string }
}

export function buildPrivacyRows(input: PrivacyInput): PrivacyRow[] {
  const rows: PrivacyRow[] = []
  const fullName = `${input.firstName ?? ''} ${input.lastName ?? ''}`.trim()

  rows.push({
    id: 'name',
    label: 'Tu nombre',
    value: fullName || '—',
    visible: true,
    note: 'Se muestra en tu perfil y en tus pedidos. No se puede cambiar.',
  })

  rows.push({
    id: 'photo',
    label: 'Tu foto',
    value: input.avatar ? 'Visible' : 'Sin foto',
    visible: !!input.avatar,
    action: { to: '/profile', label: input.avatar ? 'Cambiar' : 'Agregar' },
  })

  rows.push(
    input.username
      ? {
          id: 'profile',
          label: 'Perfil público',
          value: `@${input.username}`,
          visible: true,
          action: { to: `/p/${input.username}`, label: 'Ver cómo se ve' },
        }
      : {
          id: 'profile',
          label: 'Perfil público',
          value: 'Sin enlace propio',
          visible: false,
          note: 'Elige un @usuario para tener una página pública que puedas compartir.',
          action: { to: '/profile', label: 'Elegir @usuario' },
        },
  )

  if (input.store) {
    const storePublic = input.store.isPublic !== false
    rows.push({
      id: 'store',
      label: 'Tu tienda',
      value: storePublic ? 'Visible para todos' : 'Oculta',
      visible: storePublic,
      action: { to: '/settings?seccion=negocio', label: 'Cambiar' },
    })

    const wantsContact = input.store.showPublicContact !== false
    const adminAllows = input.globalPublicContact !== false
    const contactVisible = storePublic && wantsContact && adminAllows
    rows.push({
      id: 'storeContact',
      label: 'Teléfono y correo de la tienda',
      value: contactVisible ? 'Visibles' : 'Ocultos',
      visible: contactVisible,
      note: !adminAllows
        ? 'La plataforma tiene el contacto público desactivado para todas las tiendas.'
        : !storePublic
          ? 'Tu tienda está oculta, así que nadie ve tampoco su contacto.'
          : undefined,
      action: adminAllows ? { to: '/settings?seccion=negocio', label: 'Cambiar' } : undefined,
    })
  }

  return rows
}
