// Rutas accesibles sin sesión activa. Single source of truth compartida entre
// middleware/auth.ts y layouts/default.vue — ambos deben coincidir en qué
// rutas NO requieren autenticación.
export const PUBLIC_ROUTES: string[] = [
  '/', '/pricing', '/login', '/register',
  '/recover-password', '/reset-password',
  '/verify-email', '/auth/google/callback', '/auth/2fa-verify',
  '/privacy', '/terms', '/support', '/account-deletion',
  '/explorar',
  // Red de comida: quién vende comida preparada cerca y cómo la entrega.
  '/comida',
  // Nexo: lo útil de la zona se lee con un enlace de WhatsApp, sin cuenta.
  '/nexo',
  // Un dueño cuya cuenta creó un promotor la reclama sin tener sesión todavía.
  '/reclamar',
  // Buscar es de lectura: un visitante (por ejemplo desde un QR o un enlace de
  // WhatsApp) debe ver resultados sin registrarse. Pedir, postularse o guardar
  // sí piden sesión en el momento de actuar.
  '/s',
  // Ruta anterior de Descubrir: 00.redirects.global la lleva a /s antes de que
  // el middleware de sesión la evalúe; se deja pública por si acaso.
  '/search',
]

// Dentro de un prefijo público, estas rutas sí piden sesión.
const PRIVATE_ROUTES: string[] = ['/nexo/alertas']

export function isPublicRoute(path: string): boolean {
  if (PRIVATE_ROUTES.includes(path.replace(/\/+$/, ''))) return false
  return (
    PUBLIC_ROUTES.some(r => path === r) ||
    path.startsWith('/p/') ||
    path.startsWith('/nexo/') ||
    path.startsWith('/loja/') ||
    path.startsWith('/servicio/') ||
    // El cliente abre el enlace del presupuesto y responde sin cuenta.
    path.startsWith('/presupuesto/') ||
    // Reservar en un lote sin cuenta y seguir esa reserva con su enlace secreto.
    path.startsWith('/lote/') ||
    path.startsWith('/reserva/') ||
    path.startsWith('/pro/')
  )
}
