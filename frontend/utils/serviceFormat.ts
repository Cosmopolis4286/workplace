// Formato de datos de servicios del catálogo (duración y modalidades).

/** Minutos → "45 min", "2 h", "1 h 30 min", "3 d" (jornadas de 24 h). */
export function formatServiceDuration(minutes: number | null | undefined): string {
  if (!minutes || minutes <= 0) return ''
  if (minutes < 60) return `${minutes} min`
  if (minutes < 60 * 24) {
    const h = Math.floor(minutes / 60)
    const m = minutes % 60
    return m ? `${h} h ${m} min` : `${h} h`
  }
  const d = Math.round((minutes / (60 * 24)) * 10) / 10
  return `${d} d`
}

/** Modalidades del servicio como etiquetas legibles ('ANY' = ambas). */
export function serviceModalityLabels(modalities: string[] | null | undefined): string[] {
  const list = modalities ?? []
  if (list.length === 0 || list.includes('ANY')) return ['Presencial', 'Remoto']
  const out: string[] = []
  if (list.includes('IN_PERSON')) out.push('Presencial')
  if (list.includes('REMOTE')) out.push('Remoto')
  return out
}
