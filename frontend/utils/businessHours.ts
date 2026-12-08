// Horario de atención estructurado (espejo de backend/common/utils/business-hours.util).
// El estado "Abierto ahora" se calcula en el navegador con la zona horaria del
// comercio: la API es cacheable y no depende de la hora del servidor.

export const WEEK_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
export type WeekDay = typeof WEEK_DAYS[number]

export interface TimeRange { open: string; close: string }

export interface BusinessHours {
  timezone: string
  days: Record<WeekDay, TimeRange[]>
}

export const DAY_LABELS: Record<WeekDay, string> = {
  mon: 'Lunes', tue: 'Martes', wed: 'Miércoles', thu: 'Jueves', fri: 'Viernes', sat: 'Sábado', sun: 'Domingo',
}

export const DEFAULT_TIMEZONE = 'America/Caracas'
export const MAX_RANGES_PER_DAY = 3

export function emptyWeek(): Record<WeekDay, TimeRange[]> {
  return { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] }
}

const toMinutes = (t: string) => {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}

/** '18:30' → '6:30 pm' */
export function formatTime12(t: string): string {
  const [h, m] = t.split(':').map(Number)
  const suffix = h >= 12 ? 'pm' : 'am'
  const hour = h % 12 === 0 ? 12 : h % 12
  return `${hour}:${String(m).padStart(2, '0')} ${suffix}`
}

export function formatRange(r: TimeRange): string {
  return `${formatTime12(r.open)} – ${formatTime12(r.close)}`
}

/** Lee un valor llegado de la API sin confiar en su forma. */
export function parseBusinessHours(raw: unknown): BusinessHours | null {
  if (!raw || typeof raw !== 'object') return null
  const input = raw as { timezone?: unknown; days?: unknown }
  if (!input.days || typeof input.days !== 'object') return null
  const rawDays = input.days as Record<string, unknown>
  const days = emptyWeek()
  let total = 0
  for (const d of WEEK_DAYS) {
    const list = rawDays[d]
    if (!Array.isArray(list)) continue
    for (const r of list) {
      const open = (r as TimeRange)?.open
      const close = (r as TimeRange)?.close
      if (typeof open === 'string' && typeof close === 'string' && /^\d\d:\d\d$/.test(open) && /^\d\d:\d\d$/.test(close)) {
        days[d].push({ open, close })
        total++
      }
    }
  }
  if (total === 0) return null
  const tz = typeof input.timezone === 'string' && input.timezone ? input.timezone : DEFAULT_TIMEZONE
  return { timezone: tz, days }
}

const WEEKDAY_INDEX: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 }

/** Día de la semana (0 = lunes) y minutos desde medianoche en la zona dada. */
export function localParts(now: Date, timezone: string): { day: number; minutes: number } {
  let parts: Intl.DateTimeFormatPart[]
  try {
    parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(now)
  }
  catch {
    parts = new Intl.DateTimeFormat('en-US', {
      timeZone: DEFAULT_TIMEZONE, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(now)
  }
  const get = (t: string) => parts.find(p => p.type === t)?.value ?? '0'
  return {
    day: WEEKDAY_INDEX[get('weekday')] ?? 0,
    minutes: (Number(get('hour')) % 24) * 60 + Number(get('minute')),
  }
}

export interface OpenStatus {
  open: boolean
  /** "Abierto · cierra 8:00 pm" / "Cerrado · abre mañana 9:00 am" */
  label: string
}

export function getOpenStatus(hours: BusinessHours | null | undefined, now: Date = new Date()): OpenStatus | null {
  if (!hours) return null
  const { day, minutes } = localParts(now, hours.timezone)

  // ¿Abierto por una franja de hoy?
  for (const r of hours.days[WEEK_DAYS[day]]) {
    const o = toMinutes(r.open)
    const c = toMinutes(r.close)
    const overnight = c <= o
    if (overnight ? minutes >= o : minutes >= o && minutes < c) {
      return { open: true, label: `Abierto · cierra ${formatTime12(r.close)}` }
    }
  }
  // ¿Abierto por la franja nocturna de ayer?
  for (const r of hours.days[WEEK_DAYS[(day + 6) % 7]]) {
    const o = toMinutes(r.open)
    const c = toMinutes(r.close)
    if (c <= o && minutes < c) {
      return { open: true, label: `Abierto · cierra ${formatTime12(r.close)}` }
    }
  }

  // Cerrado: próxima apertura.
  const todayNext = hours.days[WEEK_DAYS[day]]
    .filter(r => toMinutes(r.open) > minutes)
    .sort((a, b) => toMinutes(a.open) - toMinutes(b.open))[0]
  if (todayNext) return { open: false, label: `Cerrado · abre hoy ${formatTime12(todayNext.open)}` }
  for (let i = 1; i <= 7; i++) {
    const idx = (day + i) % 7
    const first = [...hours.days[WEEK_DAYS[idx]]].sort((a, b) => toMinutes(a.open) - toMinutes(b.open))[0]
    if (first) {
      const when = i === 1 ? 'mañana' : `el ${DAY_LABELS[WEEK_DAYS[idx]].toLowerCase()}`
      return { open: false, label: `Cerrado · abre ${when} ${formatTime12(first.open)}` }
    }
  }
  return { open: false, label: 'Cerrado' }
}

/** Filas "Lunes · 9:00 am – 6:00 pm" para la lista semanal (días iguales agrupados). */
export function weeklySummary(hours: BusinessHours): { days: string; text: string }[] {
  const rows: { keys: WeekDay[]; text: string }[] = []
  for (const d of WEEK_DAYS) {
    const text = hours.days[d].length ? hours.days[d].map(formatRange).join(', ') : 'Cerrado'
    const last = rows[rows.length - 1]
    if (last && last.text === text) last.keys.push(d)
    else rows.push({ keys: [d], text })
  }
  return rows.map(r => ({
    days: r.keys.length === 1
      ? DAY_LABELS[r.keys[0]]
      : `${DAY_LABELS[r.keys[0]]} a ${DAY_LABELS[r.keys[r.keys.length - 1]]}`,
    text: r.text,
  }))
}

/** Mensaje de error del editor, o null si el horario es válido. */
export function validateWeek(days: Record<WeekDay, TimeRange[]>): string | null {
  for (const d of WEEK_DAYS) {
    const list = [...days[d]]
    for (const r of list) {
      if (!r.open || !r.close) return `${DAY_LABELS[d]}: completa la hora de apertura y cierre`
      if (r.open === r.close) return `${DAY_LABELS[d]}: apertura y cierre no pueden ser iguales`
    }
    list.sort((a, b) => toMinutes(a.open) - toMinutes(b.open))
    for (let i = 1; i < list.length; i++) {
      const p = list[i - 1]
      const end = toMinutes(p.close) <= toMinutes(p.open) ? 1440 : toMinutes(p.close)
      if (toMinutes(list[i].open) < end) return `${DAY_LABELS[d]}: hay franjas que se solapan`
    }
  }
  return null
}
