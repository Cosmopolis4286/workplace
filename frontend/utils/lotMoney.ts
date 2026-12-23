/** «$1.234,50» para USD; otra moneda lleva su código delante. */
export function money(n: number, currencyCode = 'USD'): string {
  const text = n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return currencyCode === 'USD' ? `$${text}` : `${currencyCode} ${text}`
}
