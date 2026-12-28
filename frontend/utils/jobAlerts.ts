// Alertas de empleo («avísame cuando haya»): texto que se guarda y comparación
// con las que ya tiene la persona. Mismas reglas que el servidor (3 a 80
// caracteres, espacios limpios, en minúsculas).

export interface JobAlertRow {
  id: string
  query: string
  createdAt: string
}

export function jobAlertText(term: string): string | null {
  const clean = term.replace(/\s+/g, ' ').trim().toLowerCase()
  return clean.length >= 3 && clean.length <= 80 ? clean : null
}

export function hasJobAlert(alerts: readonly Pick<JobAlertRow, 'query'>[], text: string): boolean {
  const t = text.toLowerCase()
  return alerts.some(a => a.query.toLowerCase() === t)
}

/** «hoy», «ayer» o «hace N días» para la lista de alertas. */
export function alertCreatedLabel(iso: string, now: Date = new Date()): string {
  const days = Math.floor((now.getTime() - new Date(iso).getTime()) / 86_400_000)
  if (!Number.isFinite(days) || days <= 0) return 'hoy'
  if (days === 1) return 'ayer'
  return `hace ${days} días`
}
