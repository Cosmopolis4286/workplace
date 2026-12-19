/**
 * Franjas en que el comprador pasará a recoger su pedido. Lista cerrada
 * (igual que CATALOG_PICKUP_WINDOWS del backend): quien trabaja fuera del
 * pueblo pide ahora y avisa cuándo pasa, sin texto libre.
 */
export const PICKUP_WINDOWS = [
  { value: 'TODAY_MORNING', label: 'Hoy en la mañana' },
  { value: 'TODAY_AFTERNOON', label: 'Hoy en la tarde' },
  { value: 'TODAY_EVENING', label: 'Hoy en la noche' },
  { value: 'TOMORROW_MORNING', label: 'Mañana en la mañana' },
  { value: 'TOMORROW_AFTERNOON', label: 'Mañana en la tarde' },
] as const

export type PickupWindow = (typeof PICKUP_WINDOWS)[number]['value']

/** Etiqueta legible; null si no hay franja o no se reconoce. */
export function pickupWindowLabel(value: string | null | undefined): string | null {
  return PICKUP_WINDOWS.find(w => w.value === value)?.label ?? null
}

/** La franja solo aplica al retiro en local; con otra entrega se descarta. */
export function pickupWindowFor(deliveryType: string, value: PickupWindow | '' | null | undefined): PickupWindow | undefined {
  return deliveryType === 'PICKUP' && value ? value : undefined
}
