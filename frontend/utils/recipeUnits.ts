/**
 * Unidades de receta. El stock del insumo es entero y está en SU unidad base
 * (p. ej. gramos); la receta se puede escribir en una unidad mayor (kg) y se
 * convierte a la base antes de guardarse, así 0,25 kg → 250 g sin tocar el
 * tipo de dato del stock.
 */
export type BaseKind = 'g' | 'ml' | 'unit'

export interface UnitOption {
  value: string
  label: string
  factor: number // cuántas unidades base hay en esta
}

export function baseKind(unit: string | null | undefined): BaseKind {
  const u = (unit ?? '').trim().toLowerCase()
  if (['g', 'gr', 'grs', 'gramo', 'gramos'].includes(u)) return 'g'
  if (['ml', 'mililitro', 'mililitros', 'cc'].includes(u)) return 'ml'
  return 'unit'
}

export function unitOptions(unit: string | null | undefined): UnitOption[] {
  const kind = baseKind(unit)
  if (kind === 'g') return [{ value: 'g', label: 'g', factor: 1 }, { value: 'kg', label: 'kg', factor: 1000 }]
  if (kind === 'ml') return [{ value: 'ml', label: 'ml', factor: 1 }, { value: 'l', label: 'L', factor: 1000 }]
  return [{ value: 'base', label: unit?.trim() || 'unidad', factor: 1 }]
}

/** Cantidad escrita (admite decimales) → entero en unidad base, o null si no es exacta. */
export function toBase(amount: number, factor: number): number | null {
  if (!Number.isFinite(amount) || amount <= 0) return null
  const base = Math.round(amount * factor * 1e6) / 1e6
  return Number.isInteger(base) && base >= 1 ? base : null
}

/** Base → texto legible (1500 g → "1,5 kg"). */
export function formatBase(base: number, unit: string | null | undefined): string {
  const kind = baseKind(unit)
  const fmt = (n: number) => new Intl.NumberFormat('es-VE', { maximumFractionDigits: 3 }).format(n)
  if (kind === 'g') return base >= 1000 ? `${fmt(base / 1000)} kg` : `${fmt(base)} g`
  if (kind === 'ml') return base >= 1000 ? `${fmt(base / 1000)} L` : `${fmt(base)} ml`
  return `${fmt(base)} ${unit?.trim() || 'unidad'}`
}
