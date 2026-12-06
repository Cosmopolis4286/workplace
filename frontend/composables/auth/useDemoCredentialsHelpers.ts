/**
 * Lógica pura de las cuentas demo (tipo de cuenta, orden y grupos), separada
 * del componente para poder probarla. Antes este archivo tenía helpers
 * heredados de otro proyecto (roles admin/commerce/player, rutas
 * /player/dashboard) que nada usaba.
 */
import { PROFILE_KIND_LABELS } from '../../config/roles.config'
import type { DemoCredential } from './useDemoCredentials'

export type DemoKindKey =
  | 'SUPERADMIN'
  | 'ADMIN'
  | 'BUSINESS'
  | 'SERVICE_PROVIDER'
  | 'FREELANCER'
  | 'ORPHAN_PROFESSIONAL'
  | 'JOB_SEEKER'
  | 'CLIENT'

export type DemoGroupKey = 'recent' | 'staff' | 'business' | 'providers' | 'clients'

export interface DemoKind {
  key: DemoKindKey
  label: string
  icon: string
  /** Degradado del icono de la tarjeta. */
  color: string
  /** Etiqueta de color junto al nombre. */
  badge: string
  /** Punto de color de la leyenda. */
  dot: string
  group: Exclude<DemoGroupKey, 'recent'>
  /** Qué hace esa cuenta, para la leyenda. */
  hint: string
}

const KINDS: Record<DemoKindKey, DemoKind> = {
  SUPERADMIN: { key: 'SUPERADMIN', label: 'Superadmin', icon: 'shield-check', color: 'from-purple-500 to-purple-700', badge: 'bg-purple-100 text-purple-700', dot: 'bg-purple-500', group: 'staff', hint: 'acceso total a la administración' },
  ADMIN: { key: 'ADMIN', label: 'Admin', icon: 'shield-check', color: 'from-blue-500 to-blue-700', badge: 'bg-blue-100 text-blue-700', dot: 'bg-blue-500', group: 'staff', hint: 'gestiona usuarios y revisiones' },
  BUSINESS: { key: 'BUSINESS', label: PROFILE_KIND_LABELS.BUSINESS.label, icon: 'building-storefront', color: 'from-orange-400 to-amber-500', badge: PROFILE_KIND_LABELS.BUSINESS.badge, dot: PROFILE_KIND_LABELS.BUSINESS.dot, group: 'business', hint: 'negocio con catálogo propio' },
  SERVICE_PROVIDER: { key: 'SERVICE_PROVIDER', label: PROFILE_KIND_LABELS.SERVICE_PROVIDER.label, icon: 'wrench', color: 'from-cyan-500 to-blue-500', badge: PROFILE_KIND_LABELS.SERVICE_PROVIDER.badge, dot: PROFILE_KIND_LABELS.SERVICE_PROVIDER.dot, group: 'providers', hint: 'presta un servicio (delivery, oficios)' },
  FREELANCER: { key: 'FREELANCER', label: PROFILE_KIND_LABELS.FREELANCER.label, icon: 'briefcase', color: 'from-teal-500 to-cyan-600', badge: PROFILE_KIND_LABELS.FREELANCER.badge, dot: PROFILE_KIND_LABELS.FREELANCER.dot, group: 'providers', hint: 'profesional independiente' },
  // Rol PROFESIONAL sin ningún perfil activo (dato incompleto del seed).
  ORPHAN_PROFESSIONAL: { key: 'ORPHAN_PROFESSIONAL', label: 'Profesional sin perfil', icon: 'briefcase', color: 'from-gray-400 to-gray-600', badge: 'bg-gray-100 text-gray-600', dot: 'bg-gray-400', group: 'providers', hint: 'rol profesional sin perfil activo' },
  JOB_SEEKER: { key: 'JOB_SEEKER', label: 'Busca empleo', icon: 'briefcase', color: 'from-indigo-500 to-violet-600', badge: 'bg-indigo-100 text-indigo-700', dot: 'bg-indigo-500', group: 'clients', hint: 'se postula a ofertas de empleo' },
  CLIENT: { key: 'CLIENT', label: 'Cliente', icon: 'user', color: 'from-emerald-500 to-green-600', badge: 'bg-emerald-100 text-emerald-700', dot: 'bg-emerald-500', group: 'clients', hint: 'compra y contrata servicios' },
}

export const DEMO_GROUP_LABELS: Record<DemoGroupKey, string> = {
  recent: 'Último usado',
  staff: 'Equipo',
  business: 'Negocios',
  providers: 'Prestadores y autónomos',
  clients: 'Clientes y candidatos',
}

const GROUP_ORDER: Array<Exclude<DemoGroupKey, 'recent'>> = ['staff', 'business', 'providers', 'clients']

/**
 * Tipo de cuenta que se muestra en la tarjeta. El personal (Superadmin/Admin)
 * se identifica por su ROL: todo usuario tiene además el perfil «Cliente»
 * siempre activo, y mirar primero el perfil mostraba a un Admin como
 * «Comprador». El resto se identifica por su perfil de negocio; sin perfil
 * de negocio es un Cliente.
 */
export function demoKindOf(cred: Pick<DemoCredential, 'role' | 'profileType' | 'subtype'>): DemoKind {
  if (cred.role === 'SUPERADMIN') return KINDS.SUPERADMIN
  if (cred.role === 'ADMIN') return KINDS.ADMIN
  if (cred.profileType === 'BUSINESS') return KINDS.BUSINESS
  if (cred.profileType === 'PROFESSIONAL' && cred.subtype === 'SERVICE_PROVIDER') return KINDS.SERVICE_PROVIDER
  if (cred.profileType === 'PROFESSIONAL') return KINDS.FREELANCER
  if (cred.profileType === 'JOB_SEEKER') return KINDS.JOB_SEEKER
  if (cred.role === 'PROFESIONAL') return KINDS.ORPHAN_PROFESSIONAL
  return KINDS.CLIENT
}

/** Sin contraseña en la respuesta (el seed no la dejó) no se puede entrar. */
export function hasDemoPassword(cred: Pick<DemoCredential, 'password'>): boolean {
  return typeof cred.password === 'string' && cred.password.length > 0
}

export interface DemoGroup {
  key: DemoGroupKey
  label: string
  items: Array<{ cred: DemoCredential; kind: DemoKind }>
}

const KIND_ORDER = Object.keys(KINDS) as DemoKindKey[]

/**
 * Agrupa y ordena las cuentas: primero la última que se usó (para volver a
 * entrar con un clic), luego Equipo → Negocios → Prestadores → Clientes, y
 * dentro de cada grupo por tipo y nombre.
 */
export function groupDemoCredentials(credentials: readonly DemoCredential[], lastUsedEmail?: string | null): DemoGroup[] {
  const entries = credentials.map(cred => ({ cred, kind: demoKindOf(cred) }))
  const byName = (a: { cred: DemoCredential; kind: DemoKind }, b: { cred: DemoCredential; kind: DemoKind }) =>
    KIND_ORDER.indexOf(a.kind.key) - KIND_ORDER.indexOf(b.kind.key) || a.cred.label.localeCompare(b.cred.label, 'es')

  const groups: DemoGroup[] = []
  const recent = lastUsedEmail ? entries.find(e => e.cred.email === lastUsedEmail) : undefined
  if (recent) groups.push({ key: 'recent', label: DEMO_GROUP_LABELS.recent, items: [recent] })

  for (const key of GROUP_ORDER) {
    const items = entries.filter(e => e.kind.group === key && e !== recent).sort(byName)
    if (items.length) groups.push({ key, label: DEMO_GROUP_LABELS[key], items })
  }
  return groups
}

/** Tipos de cuenta presentes, para la leyenda (solo los que hay en la lista). */
export function kindsPresent(credentials: readonly DemoCredential[]): DemoKind[] {
  const present = new Set(credentials.map(c => demoKindOf(c).key))
  return KIND_ORDER.filter(k => present.has(k)).map(k => KINDS[k])
}
