/**
 * Importes en pantalla. Dos reglas que antes no se cumplían:
 *
 * 1. Un importe nunca lleva la etiqueta de otra moneda. Los datos de un
 *    comercio están en su moneda (USD por defecto); mostrar 142,14 USD como
 *    "Bs.S 142,14" lo subvaloraba 245 veces. Si falta la tasa para convertir,
 *    se muestra en su propia moneda.
 * 2. Bolívares como "Bs" (el símbolo "Bs.S" que da Intl para es-VE no es el que
 *    se usa), dólares como "$".
 *
 * La tasa es "unidades de la moneda por 1 USD" (ExchangeRate.rateToUsd).
 */

export type RateLookup = (code: string) => number | null

const number = (n: number) =>
  new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)

export function formatMoney(value: number, code: string, symbol?: string | null): string {
  if (!Number.isFinite(value)) return '—'
  if (code === 'USD') return `$${number(value)}`
  if (code === 'VES') return `Bs ${number(value)}`
  return `${symbol || code} ${number(value)}`
}

/** `value` en `from` expresado en `to`, o null si falta alguna tasa. */
export function convertMoney(value: number, from: string, to: string, rateOf: RateLookup): number | null {
  if (from === to) return value
  const rFrom = from === 'USD' ? 1 : rateOf(from)
  const rTo = to === 'USD' ? 1 : rateOf(to)
  if (!rFrom || !rTo || rFrom <= 0 || rTo <= 0) return null
  return (value / rFrom) * rTo
}

export interface MoneyParts {
  /** Importe en la moneda que el usuario eligió ver (o en la suya si no se puede convertir). */
  primary: string
  /** Equivalente en la otra moneda del país (USD ↔ Bs), o null si no hay tasa. */
  secondary: string | null
}

export function moneyParts(
  value: number | null | undefined,
  from: string,
  display: string,
  rateOf: RateLookup,
  symbolOf?: (code: string) => string | null,
): MoneyParts {
  if (value === null || value === undefined) return { primary: '—', secondary: null }
  const shown = convertMoney(value, from, display, rateOf)
  const primaryCode = shown === null ? from : display
  const primaryValue = shown === null ? value : shown
  const primary = formatMoney(primaryValue, primaryCode, symbolOf?.(primaryCode))

  // El equivalente es la otra moneda del par USD/Bs.
  const otherCode = primaryCode === 'USD' ? 'VES' : 'USD'
  const other = convertMoney(primaryValue, primaryCode, otherCode, rateOf)
  return { primary, secondary: other === null ? null : `≈ ${formatMoney(other, otherCode)}` }
}
