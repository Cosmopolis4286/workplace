// Ramos de negocio de la red. Es la primera división de /search (igual que las
// «verticales» de iFood): cada tienda pertenece a uno y sus categorías solo se
// muestran dentro de él. La lista debe coincidir con el enum CommerceSector del
// backend (prisma/schema.prisma).
export type CommerceSector =
  | 'FOOD' | 'GROCERY' | 'HARDWARE' | 'PHARMACY' | 'AGRO' | 'HOME_FASHION' | 'OTHER'

export interface SectorMeta {
  value: CommerceSector
  label: string
  emoji: string
  /** Una línea para el dueño al elegir el ramo de su negocio. */
  hint: string
}

export const COMMERCE_SECTORS: readonly SectorMeta[] = [
  { value: 'FOOD', label: 'Comida preparada', emoji: '🍽️', hint: 'Restaurantes, comida rápida, panaderías, dulces' },
  { value: 'GROCERY', label: 'Bodega y abasto', emoji: '🛒', hint: 'Víveres, bebidas, charcutería, limpieza' },
  { value: 'HARDWARE', label: 'Ferretería y construcción', emoji: '🔧', hint: 'Herramientas, pinturas, plomería, materiales' },
  { value: 'PHARMACY', label: 'Farmacia y salud', emoji: '💊', hint: 'Medicinas, cuidado personal, ópticas' },
  { value: 'AGRO', label: 'Agro y pesca', emoji: '🐟', hint: 'Productores, pescadores, granjas, viveros' },
  { value: 'HOME_FASHION', label: 'Hogar y ropa', emoji: '🏠', hint: 'Muebles, ropa, calzado, decoración' },
  { value: 'OTHER', label: 'Otros', emoji: '🛍️', hint: 'Lo que no encaja en los demás ramos' },
]

export function sectorMeta(value: string | null | undefined): SectorMeta | undefined {
  return COMMERCE_SECTORS.find(s => s.value === value)
}

export function isCommerceSector(value: unknown): value is CommerceSector {
  return COMMERCE_SECTORS.some(s => s.value === value)
}

export type SectorCounts = Record<CommerceSector, number> & { all: number }

/**
 * Opciones del selector de /search: «Todo» y solo los ramos que tienen algo
 * para mostrar. El ramo activo se conserva aunque se quede en cero, para que
 * quien lo eligió no lo vea desaparecer.
 */
export function sectorOptions(counts: SectorCounts | null, active: CommerceSector | ''): (SectorMeta | { value: ''; label: string; emoji: string; hint: string })[] {
  const visible = COMMERCE_SECTORS.filter(s => !counts || counts[s.value] > 0 || s.value === active)
  return [{ value: '', label: 'Todo', emoji: '🛍️', hint: '' }, ...visible]
}
