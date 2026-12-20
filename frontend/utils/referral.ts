/**
 * Invitaciones entre usuarios: el código viaja en el enlace `/register?ref=CODIGO`
 * y se recuerda en el navegador por si la persona mira la app antes de registrarse.
 */
const STORAGE_KEY = 'wp-referral-code'

/** Deja solo letras y números en mayúsculas; vacío si no parece un código. */
export function sanitizeReferralCode(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  const code = raw.trim().toUpperCase()
  return /^[A-Z0-9]{4,20}$/.test(code) ? code : ''
}

export function referralLink(origin: string, code: string): string {
  return `${origin.replace(/\/$/, '')}/register?ref=${encodeURIComponent(code)}`
}

export function referralMessage(link: string): string {
  return `Te invito a Workplace, la app para comprar, vender y encontrar servicios en Casacoima. Entra con mi invitación: ${link}`
}

export function referralWhatsAppUrl(link: string): string {
  return `https://wa.me/?text=${encodeURIComponent(referralMessage(link))}`
}

export function rememberReferralCode(raw: unknown): void {
  const code = sanitizeReferralCode(raw)
  if (!code || typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(STORAGE_KEY, code)
  } catch {
    // Modo privado o cuota llena: el enlace igual funciona en esta visita.
  }
}

export function recalledReferralCode(): string {
  if (typeof localStorage === 'undefined') return ''
  try {
    return sanitizeReferralCode(localStorage.getItem(STORAGE_KEY))
  } catch {
    return ''
  }
}

export function forgetReferralCode(): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Nada que limpiar.
  }
}
