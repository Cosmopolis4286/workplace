import { toWhatsappNumber } from './fiadoReminder'

/** Pedido de reposición al proveedor, listo para enviar por WhatsApp. */
export function restockMessage(opts: {
  supplierName?: string | null
  productName: string
  quantity: number
  commerceName?: string | null
}): string {
  const who = opts.supplierName?.trim() ? ` ${opts.supplierName.trim()}` : ''
  const from = opts.commerceName?.trim() ? ` de ${opts.commerceName.trim()}` : ''
  return `Hola${who}, te escribo${from}. Necesito reponer ${opts.quantity} unidades de ${opts.productName}. ¿Tienes disponible y a qué precio? Gracias.`
}

/** Enlace wa.me con el pedido; sin teléfono abre WhatsApp para elegir el contacto. */
export function restockWhatsappUrl(phone: string | null | undefined, text: string): string {
  return `https://wa.me/${toWhatsappNumber(phone) ?? ''}?text=${encodeURIComponent(text)}`
}
