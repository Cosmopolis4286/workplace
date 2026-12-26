// Etiquetas de entrega que se muestran en el encabezado de la tienda pública
// (/loja/:slug): lo primero que pregunta un cliente es si hacen envío, cuánto
// cuesta y cuánto tardan. Los datos ya llegaban de la API pero no se mostraban.

export interface StoreDeliverySettings {
  avgPrepTime?: number | null
  avgDeliveryTime?: number | null
  freeDeliveryMinimum?: number | null
  deliveryZones?: readonly { readonly name: string; readonly fee: number }[] | null
  pickupEnabled?: boolean
  platformDelivery?: boolean
}

export interface DeliveryChip {
  key: string
  icon: string
  text: string
}

/**
 * @param money formatea un monto en la moneda del comercio (p. ej. `primaryPrice`)
 */
export function buildDeliveryChips(
  settings: StoreDeliverySettings | null | undefined,
  money: (amount: number) => string,
): DeliveryChip[] {
  if (!settings) return []
  const chips: DeliveryChip[] = []

  const zones = (settings.deliveryZones ?? []).filter(z => Number.isFinite(Number(z.fee)))
  const prep = Number(settings.avgPrepTime ?? 0)
  const eta = Number(settings.avgDeliveryTime ?? 0)
  const freeFrom = Number(settings.freeDeliveryMinimum ?? 0)

  if (zones.length > 0) {
    const fees = zones.map(z => Number(z.fee))
    const min = Math.min(...fees)
    const max = Math.max(...fees)
    let text: string
    if (max === 0) text = 'Envío gratis'
    else if (min === max) text = `Envío ${money(min)}`
    else text = `Envío desde ${money(min)}`
    if (zones.length > 1) text += ` · ${zones.length} zonas`
    chips.push({ key: 'delivery', icon: '🛵', text })
    if (freeFrom > 0 && max > 0) {
      chips.push({ key: 'free', icon: '🎁', text: `Envío gratis desde ${money(freeFrom)}` })
    }
    if (settings.platformDelivery) {
      chips.push({ key: 'platform', icon: '✅', text: 'Reparto por WorkPlace' })
    }
    if (eta > 0) chips.push({ key: 'eta', icon: '⏱', text: `Entrega ~${eta} min` })
  }

  // Retiro: activo salvo que el comercio lo desactive explícitamente.
  if (settings.pickupEnabled !== false) {
    chips.push({ key: 'pickup', icon: '🏪', text: 'Retiro en el local' })
  }

  if (prep > 0) chips.push({ key: 'prep', icon: '👨‍🍳', text: `Listo en ~${prep} min` })

  return chips
}
