import { fromLocalInput, normalizeCompareAtPrice } from './promo'

// Campos que la API acepta al crear o editar un producto (CreateProductDto).
// El formulario parte del producto completo (id, category, salesCount…), y la
// API rechaza con 400 cualquier campo que no conozca: por eso se envían solo
// estos.
const EDITABLE_FIELDS = [
  'name', 'description', 'price', 'cost', 'stock', 'minStock', 'maxStock', 'unit',
  'status', 'preparationTime', 'calories', 'ingredients', 'allergens',
  'tags', 'brand', 'gtin', 'forSale', 'bnplEligible', 'categoryId', 'isFeatured',
] as const

export function toProductPayload(form: Record<string, any>): Record<string, any> {
  const payload: Record<string, any> = {}
  for (const key of EDITABLE_FIELDS) {
    if (form[key] !== undefined) payload[key] = form[key]
  }
  // La API valida `image` como URL absoluta. Una foto subida a la plataforma es
  // una ruta relativa (/uploads/…): no se reenvía, así queda como está; solo se
  // envía una URL nueva o null si el dueño borró el campo.
  if (form.image !== undefined) {
    const image = typeof form.image === 'string' ? form.image.trim() : form.image
    if (!image) payload.image = null
    else if (/^https?:\/\//i.test(image)) payload.image = image
  }
  // Fecha de vencimiento (AAAA-MM-DD): vacía la quita; sin la clave no se toca.
  if (form.expiresAt !== undefined) payload.expiresAt = form.expiresAt || null
  payload.compareAtPrice = normalizeCompareAtPrice(form.compareAtPrice)
  // Sin oferta no hay fecha; con oferta, la API exige el fin (datetime-local → ISO).
  payload.offerEndsAt = payload.compareAtPrice === null ? null : fromLocalInput(form.offerEndsAt)
  return payload
}
