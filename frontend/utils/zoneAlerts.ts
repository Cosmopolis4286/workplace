// Alertas de zona de Nexo («avísame cuando publiquen X en mi zona»). Mismas
// reglas de texto que las alertas de empleo (3 a 80 caracteres, en minúsculas).
export { jobAlertText as zoneAlertText } from '~/utils/jobAlerts'

export interface ZoneAlertRow {
  id: string
  query: string
  municipality: string
  /** Vacío = todo el municipio. */
  parish?: string
  createdAt: string
}

/** La misma búsqueda en la misma zona ya está guardada (sin importar mayúsculas). */
export function hasZoneAlert(
  alerts: readonly Pick<ZoneAlertRow, 'query' | 'municipality' | 'parish'>[],
  text: string,
  zone: string,
  parish = '',
): boolean {
  const q = text.trim().toLowerCase()
  const z = zone.trim().toLowerCase()
  const p = parish.trim().toLowerCase()
  return alerts.some(a =>
    a.query.toLowerCase() === q
    && a.municipality.trim().toLowerCase() === z
    && (a.parish ?? '').trim().toLowerCase() === p)
}

/** «El Triunfo, Casacoima» o solo «Casacoima» si la alerta es de todo el municipio. */
export function zoneAlertPlace(a: Pick<ZoneAlertRow, 'municipality' | 'parish'>): string {
  return [a.parish?.trim(), a.municipality].filter(Boolean).join(', ')
}
