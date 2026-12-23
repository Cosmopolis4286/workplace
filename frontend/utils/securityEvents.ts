/**
 * Alertas de seguridad de la cuenta (GET /auth/security-events). El backend
 * guarda eventos técnicos; aquí se traducen a algo que una persona entiende y
 * puede accionar. El `severity` que manda el backend no cubre todos los tipos,
 * así que el tono sale del tipo y solo cae a `severity` con tipos desconocidos.
 */
export interface SecurityEvent {
  type: string
  severity?: 'LOW' | 'MEDIUM' | 'HIGH'
  timestamp: string
  details?: Record<string, unknown>
}

export type EventTone = 'danger' | 'warning' | 'info'

export interface EventView {
  title: string
  detail: string
  tone: EventTone
}

const KNOWN: Record<string, EventView> = {
  REVOKED_REFRESH_TOKEN_REUSE: {
    title: 'Alguien intentó usar una sesión que ya habías cerrado',
    detail: 'Si no fuiste tú, cierra todas tus sesiones y cambia tu contraseña.',
    tone: 'danger',
  },
  REFRESH_IP_MISMATCH: {
    title: 'Tu sesión se renovó desde otra red',
    detail: 'La conexión cambió de lugar. Es normal si pasaste de Wi-Fi a datos móviles; si no, revisa tus sesiones.',
    tone: 'warning',
  },
  REFRESH_DEVICE_MISMATCH: {
    title: 'Tu sesión se renovó desde otro dispositivo',
    detail: 'Si no reconoces el dispositivo, cierra tus sesiones y cambia tu contraseña.',
    tone: 'warning',
  },
  REFRESH_TOKEN_REUSE_OR_RACE: {
    title: 'Se usó dos veces la misma sesión',
    detail: 'Suele pasar al abrir la app en dos pestañas a la vez. Si se repite, cambia tu contraseña.',
    tone: 'info',
  },
  SUSPICIOUS_USER_AGENT: {
    title: 'Acceso desde un programa poco habitual',
    detail: 'Alguien o algo entró a tu cuenta sin usar un navegador o la app normal.',
    tone: 'warning',
  },
  MULTIPLE_FAILED_LOGIN: {
    title: 'Varios intentos fallidos de inicio de sesión',
    detail: 'Alguien intentó entrar a tu cuenta con una contraseña incorrecta.',
    tone: 'danger',
  },
  BRUTE_FORCE_ATTEMPT: {
    title: 'Intento masivo de adivinar tu contraseña',
    detail: 'Bloqueamos los intentos. Cambia tu contraseña y activa la verificación en dos pasos.',
    tone: 'danger',
  },
  TOKEN_REUSE: {
    title: 'Se reutilizó una sesión anterior',
    detail: 'Si no fuiste tú, cierra todas tus sesiones y cambia tu contraseña.',
    tone: 'danger',
  },
  LOGIN_FAILED: {
    title: 'Intento fallido de inicio de sesión',
    detail: 'Se escribió una contraseña incorrecta.',
    tone: 'warning',
  },
  SESSION_EXPIRED: { title: 'Una sesión expiró', detail: 'Tuviste que volver a iniciar sesión.', tone: 'info' },
  LOGIN_SUCCESS: { title: 'Iniciaste sesión', detail: '', tone: 'info' },
  LOGOUT: { title: 'Cerraste sesión', detail: '', tone: 'info' },
}

export function describeSecurityEvent(event: SecurityEvent): EventView {
  const known = KNOWN[event.type]
  if (known) return known
  const tone: EventTone = event.severity === 'HIGH' ? 'danger' : event.severity === 'MEDIUM' ? 'warning' : 'info'
  return { title: 'Actividad de seguridad', detail: '', tone }
}

const DAY_MS = 86_400_000

/** Alertas que piden atención (no las informativas) de los últimos `days` días. */
export function attentionEvents(events: SecurityEvent[], now: number, days = 30): SecurityEvent[] {
  return events.filter((e) => {
    const at = Date.parse(e.timestamp)
    return Number.isFinite(at) && now - at <= days * DAY_MS && describeSecurityEvent(e).tone !== 'info'
  })
}

export function relativeTime(iso: string, now: number): string {
  const at = Date.parse(iso)
  if (!Number.isFinite(at)) return ''
  const minutes = Math.floor((now - at) / 60_000)
  if (minutes < 1) return 'justo ahora'
  if (minutes < 60) return `hace ${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `hace ${hours} ${hours === 1 ? 'hora' : 'horas'}`
  const days = Math.floor(hours / 24)
  if (days < 30) return `hace ${days} ${days === 1 ? 'día' : 'días'}`
  return new Date(at).toLocaleDateString('es-VE')
}
