// Formato de las calculadoras: dólares, con vista opcional en bolívares.
export function usd(n: number): string {
  return `$${n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

/** «Bs 1.234,50» a la tasa dada; sin tasa válida, texto vacío. */
export function bsOf(n: number, rate: number | null): string {
  if (!rate || rate <= 0) return ''
  return `Bs ${(n * rate).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}
