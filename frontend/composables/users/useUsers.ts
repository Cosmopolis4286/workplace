// Composable para gestión CRUD de usuarios (paralelo a useUserPermissions.ts)
import type { Role } from '~/config/roles.config'
import type { ProfessionalSubtype } from '~/composables/users/useProfileActivations'

export interface UserSubcategory { id: string; name: string }
export interface UserCategory {
  id: string; name: string; icon?: string
  allowedModules: string[]; subcategories: UserSubcategory[]
}
export interface UserProfileSummary { type: 'BUSINESS' | 'PROFESSIONAL'; subtype?: 'FREELANCER' | 'SERVICE_PROVIDER' | null }
export interface UserItem {
  id: string; firstName: string; lastName: string; email: string; phone?: string
  role: Role; isActive: boolean; createdAt: string
  suspensionReason?: AccountSuspensionReason | null
  suspensionNote?: string | null
  commerce?: { id: string; name: string }
  category?: { id: string; name: string; icon?: string } | null
  subcategory?: { id: string; name: string } | null
  // Solo el perfil de negocio ACTIVE (BUSINESS/PROFESSIONAL), si tiene uno —
  // ver profileKindOf() en config/roles.config.ts para resolverlo a un
  // label/color. Vacío para SUPERADMIN/ADMIN/NORMAL o un PROFESIONAL
  // huérfano (rol asignado sin UserProfile todavía).
  profiles: UserProfileSummary[]
}

// Role ya no distingue "tiene Commerce" de "es freelancer/service provider"
// (ambos son PROFESIONAL) — el backend requiere estos dos campos explícitos
// para saber qué UserProfile crear cuando role=PROFESIONAL. BusinessProfileType
// es un subconjunto de ProfileActivationType (useProfileActivations) — acá
// solo aplican BUSINESS/PROFESSIONAL, no CUSTOMER/JOB_SEEKER. No se
// re-exporta ProfessionalSubtype (ya lo exporta useProfileActivations.ts —
// dos exports del mismo nombre generan un warning de import duplicado en
// Nuxt); quien lo necesite lo importa de ahí directo.
export type BusinessProfileType = 'BUSINESS' | 'PROFESSIONAL'

export type AccountSuspensionReason =
  | 'FRAUD' | 'ABUSE' | 'POLICY_VIOLATION' | 'IDENTITY_ISSUE'
  | 'PAYMENT_ISSUE' | 'SECURITY' | 'USER_REQUEST' | 'OTHER'
export interface SuspensionReasonOption { value: AccountSuspensionReason; label: string }
export interface AccountStatusResult { id: string; isActive: boolean; changed: boolean }

export interface UserAdminSignals {
  servicesActive: number
  requestsAsProvider: number
  requestsPending: number
  requestsAsRequester: number
  ordersAsBuyer: number
  reportsFiled: number
  reportsAgainstOpen: number
  reportsAgainstTotal: number
  disputesOpen: number
  statementsOverdue: number
}

export interface UserAdminOverview {
  signals?: UserAdminSignals
  // Solo conteos; null si el usuario no tiene tienda.
  store?: { productsCount: number; ordersTotal: number; orders30d: number } | null
  plan?: {
    current: { name: string; status: string; endAt?: string | null } | null
    scheduled: { name: string; startAt: string } | null
  }
  user: {
    id: string; email: string; username?: string | null
    firstName: string; lastName: string; phone?: string | null
    role: Role; userType: string; isActive: boolean; emailVerified: boolean
    suspensionReason?: AccountSuspensionReason | null
    suspensionNote?: string | null
    suspendedAt?: string | null
    kycStatus: 'NONE' | 'PENDING' | 'APPROVED' | 'REJECTED'
    createdAt: string; updatedAt: string
    country?: string | null; state?: string | null; city?: string | null
    municipality?: string | null; parish?: string | null
    twoFactorEnabled: boolean
    phoneVerifiedAt?: string | null
    avatar?: string | null
    category?: { id: string; name: string } | null
    subcategory?: { id: string; name: string } | null
    commerce?: {
      id: string; name: string; isPublic: boolean; slug?: string | null
      city?: string | null; state?: string | null
      avgRating?: number | null; reviewsCount?: number; createdAt?: string
    } | null
    profiles: Array<{
      id: string; type: string; subtype?: string | null; status: string
      rejectionReason?: string | null; reviewedAt?: string | null; createdAt: string
      category?: { id: string; name: string } | null
      subcategory?: { id: string; name: string } | null
    }>
    identityVerifications: Array<{
      id: string; documentType: string; documentNumber: string; status: string
      rejectionReason?: string | null; reviewedBy?: string | null
      reviewedAt?: string | null; createdAt: string
    }>
  }
  activity: Array<{
    id: string; userId?: string | null; userEmail?: string | null
    userRole?: string | null; action: string; module: string
    summary: string; details?: Record<string, unknown> | null
    statusCode?: number | null; createdAt: string
  }>
}

export interface UserFormData {
  firstName: string; lastName: string; email: string; password: string; phone: string
  role: Role; commerceName: string; categoryId: string; subcategoryId: string
  businessProfileType: BusinessProfileType; professionalSubtype: ProfessionalSubtype
}

export interface UserListFilters {
  page: number
  limit: number
  roleFilter?: string
  categoryFilter?: string
  subcategoryFilter?: string
  search?: string
  profileKind?: 'BUSINESS' | 'FREELANCER' | 'SERVICE_PROVIDER' | ''
  statusFilter?: 'ACTIVE' | 'INACTIVE' | ''
}

export interface UsersStats {
  total: number
  commerce: number
  // Ambos cuentan solo su subtipo específico (no se solapan) — juntos con
  // `commerce` suman el total de perfiles de negocio activos.
  freelancer: number
  serviceProvider: number
  active: number
}

export function emptyUserForm(): UserFormData {
  return {
    firstName: '', lastName: '', email: '', password: '', phone: '', role: 'PROFESIONAL',
    commerceName: '', categoryId: '', subcategoryId: '',
    businessProfileType: 'BUSINESS', professionalSubtype: 'FREELANCER',
  }
}

function buildFilterParams(filters: Omit<UserListFilters, 'page' | 'limit'>) {
  const params = new URLSearchParams()
  if (filters.roleFilter) params.set('role', filters.roleFilter)
  if (filters.categoryFilter) params.set('categoryId', filters.categoryFilter)
  if (filters.subcategoryFilter) params.set('subcategoryId', filters.subcategoryFilter)
  if (filters.search) params.set('search', filters.search)
  if (filters.profileKind) params.set('profileKind', filters.profileKind)
  if (filters.statusFilter) params.set('status', filters.statusFilter)
  return params
}

export const useUsers = () => {
  const { get, put, post, patch, del } = useApi()

  async function loadCategories() {
    return get<UserCategory[]>('/users/categories')
  }

  async function listUsers(filters: UserListFilters) {
    const params = buildFilterParams(filters)
    params.set('page', String(filters.page))
    params.set('limit', String(filters.limit))
    return get<{ data: UserItem[]; total: number }>(`/users?${params}`)
  }

  // Agregados sobre todo el conjunto filtrado (no solo la página cargada),
  // usados en el header de /users.
  async function getStats(filters: Omit<UserListFilters, 'page' | 'limit'>) {
    const params = buildFilterParams(filters)
    return get<UsersStats>(`/users/stats?${params}`)
  }

  async function createUser(form: UserFormData) {
    return post('/users', {
      firstName: form.firstName, lastName: form.lastName, email: form.email,
      password: form.password, phone: form.phone || undefined, role: form.role,
      commerceName: form.commerceName || undefined,
      categoryId: form.categoryId || undefined, subcategoryId: form.subcategoryId || undefined,
      ...(form.role === 'PROFESIONAL'
        ? {
            businessProfileType: form.businessProfileType,
            ...(form.businessProfileType === 'PROFESSIONAL' ? { professionalSubtype: form.professionalSubtype } : {}),
          }
        : {}),
    })
  }

  async function updateUser(id: string, form: UserFormData) {
    return put(`/users/${id}`, {
      firstName: form.firstName, lastName: form.lastName, email: form.email,
      phone: form.phone || undefined, role: form.role,
      categoryId: form.categoryId || null, subcategoryId: form.subcategoryId || null,
      // role !== PROFESIONAL → null explícito quita el perfil de negocio
      // (ver UsersService.applyBusinessProfileType, distingue null de
      // "no enviado"). role === PROFESIONAL → siempre se manda el tipo
      // elegido en el form, así el admin puede reclasificar un usuario
      // existente (ej. de Freelancer a Comercio) sin pasos extra.
      businessProfileType: form.role === 'PROFESIONAL' ? form.businessProfileType : null,
      ...(form.role === 'PROFESIONAL' && form.businessProfileType === 'PROFESSIONAL'
        ? { professionalSubtype: form.professionalSubtype }
        : {}),
    })
  }

  async function getAdminOverview(id: string) {
    return get<UserAdminOverview>(`/users/${encodeURIComponent(id)}/admin-overview`)
  }

  // Suspender exige motivo (y nota si es "Otro"); reactivar no. Son acciones
  // explícitas: repetirlas no revierte el estado.
  async function fetchSuspensionReasons() {
    return get<SuspensionReasonOption[]>('/users/suspension-reasons')
  }

  async function suspendUser(id: string, body: { reason: AccountSuspensionReason; note?: string }) {
    return patch<AccountStatusResult>(`/users/${encodeURIComponent(id)}/suspend`, body)
  }

  async function reactivateUser(id: string, note?: string) {
    return patch<AccountStatusResult>(`/users/${encodeURIComponent(id)}/reactivate`, note ? { note } : {})
  }

  async function deleteUser(id: string) {
    return del(`/users/${id}`)
  }

  return { loadCategories, listUsers, getStats, getAdminOverview, createUser, updateUser, fetchSuspensionReasons, suspendUser, reactivateUser, deleteUser }
}
