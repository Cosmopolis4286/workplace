<template>
  <div class="space-y-6">
    <PageHeader title="Ficha del usuario" description="Identidad, perfiles, verificación y actividad administrativa" :icon="UserCircleIcon" :breadcrumb="[{ label: 'Usuarios', to: '/users' }, { label: 'Ficha' }]">
      <template #actions>
        <button
          v-if="overview?.user"
          type="button"
          class="px-4 py-2 rounded-xl text-sm font-medium border border-indigo-200 text-indigo-700 hover:bg-indigo-50"
          @click="showPermissions = true"
        >
          Permisos
        </button>
        <button
          v-if="overview?.user && canManage(overview.user)"
          type="button"
          :class="overview.user.isActive ? 'px-4 py-2 rounded-xl text-sm font-medium border border-red-200 text-red-600 hover:bg-red-50' : 'px-4 py-2 rounded-xl text-sm font-medium bg-green-600 text-white hover:bg-green-700'"
          @click="showStatusModal = true"
        >
          {{ overview.user.isActive ? 'Suspender cuenta' : 'Reactivar cuenta' }}
        </button>
        <NuxtLink to="/users" class="btn-secondary">Volver al directorio</NuxtLink>
      </template>
    </PageHeader>
    <div v-if="loading" class="card p-8 text-sm text-gray-500">Cargando ficha del usuario…</div>
    <div v-else-if="error" class="card p-6 border border-red-200 text-red-700">{{ error }} <button class="ml-3 underline" @click="load">Reintentar</button></div>
    <template v-else-if="overview?.user">
      <section class="card p-6 space-y-4">
        <div class="flex flex-wrap items-start justify-between gap-4">
          <div class="flex items-center gap-4">
            <img v-if="overview.user.avatar" :src="overview.user.avatar" alt="" class="h-14 w-14 rounded-full object-cover bg-gray-100">
            <div v-else class="h-14 w-14 rounded-full bg-gray-100 text-gray-500 flex items-center justify-center text-lg font-bold">{{ initials }}</div>
            <div>
              <h2 class="text-xl font-bold text-gray-900">{{ overview.user.firstName }} {{ overview.user.lastName }}</h2>
              <p class="text-sm text-gray-500">{{ overview.user.email }} · {{ overview.user.username ? '@' + overview.user.username : 'Sin username' }}</p>
              <p class="text-xs text-gray-400 mt-1">ID: {{ overview.user.id }}</p>
            </div>
          </div>
          <div class="flex flex-wrap gap-2">
            <span class="badge" :class="overview.user.isActive ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'">{{ overview.user.isActive ? 'Cuenta activa' : 'Cuenta suspendida' }}</span>
            <span class="badge" :class="kycClass(overview.user.kycStatus)">KYC: {{ kycLabel(overview.user.kycStatus) }}</span>
            <span class="badge" :class="overview.user.emailVerified ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'">{{ overview.user.emailVerified ? 'Correo verificado' : 'Correo sin verificar' }}</span>
            <span v-if="overview.user.commerce" class="badge" :class="storeVisibility.class">{{ storeVisibility.label }}</span>
            <span v-if="overview.plan?.current" class="badge bg-blue-50 text-blue-700">Plan {{ overview.plan.current.name }}</span>
          </div>
        </div>
        <div v-if="!overview.user.isActive" class="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <p class="font-semibold">Cuenta suspendida<span v-if="overview.user.suspendedAt"> el {{ formatDate(overview.user.suspendedAt) }}</span></p>
          <p v-if="overview.user.suspensionReason" class="mt-1">Motivo: {{ suspensionLabel(overview.user.suspensionReason) }}</p>
          <p v-if="overview.user.suspensionNote" class="mt-1 text-xs text-red-700">Nota interna: {{ overview.user.suspensionNote }}</p>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
          <div><p class="text-gray-400">Rol de acceso</p><p class="font-semibold">{{ ROLE_LABELS[overview.user.role] ?? overview.user.role }}</p></div>
          <div><p class="text-gray-400">2FA</p><p class="font-semibold">{{ overview.user.twoFactorEnabled ? 'Activado' : 'Desactivado' }}</p></div>
          <div><p class="text-gray-400">Teléfono</p><p class="font-semibold">{{ overview.user.phone || '—' }}<span v-if="overview.user.phone" class="ml-1 text-xs font-normal" :class="overview.user.phoneVerifiedAt ? 'text-green-600' : 'text-amber-600'">{{ overview.user.phoneVerifiedAt ? '✓ verificado' : 'sin verificar' }}</span></p></div>
          <div><p class="text-gray-400">Registro</p><p class="font-semibold">{{ formatDate(overview.user.createdAt) }}</p></div>
          <div><p class="text-gray-400">Ubicación</p><p class="font-semibold">{{ [overview.user.city, overview.user.state, overview.user.country].filter(Boolean).join(', ') || '—' }}</p></div>
          <div><p class="text-gray-400">Categoría</p><p class="font-semibold">{{ overview.user.category?.name || '—' }}</p></div>
          <div><p class="text-gray-400">Subcategoría</p><p class="font-semibold">{{ overview.user.subcategory?.name || '—' }}</p></div>
          <div><p class="text-gray-400">Tienda</p><p class="font-semibold">{{ overview.user.commerce?.name || 'No tiene' }}</p></div>
          <div>
            <p class="text-gray-400">Plan</p>
            <p class="font-semibold">{{ overview.plan?.current?.name || 'Sin plan de pago' }}</p>
            <p v-if="overview.plan?.current?.endAt" class="text-xs text-gray-400">vence {{ formatDay(overview.plan.current.endAt) }}</p>
            <p v-if="overview.plan?.scheduled" class="text-xs text-blue-600">luego: {{ overview.plan.scheduled.name }} ({{ formatDay(overview.plan.scheduled.startAt) }})</p>
          </div>
        </div>
      </section>
      <section v-if="attention.length" class="rounded-2xl border border-amber-200 bg-amber-50 p-5 space-y-2" aria-label="Señales de atención">
        <h3 class="text-sm font-semibold text-amber-900">Requiere atención</h3>
        <ul class="space-y-1.5">
          <li v-for="a in attention" :key="a.text" class="flex flex-wrap items-center gap-x-3 text-sm text-amber-900">
            <span>{{ a.text }}</span>
            <NuxtLink v-if="a.to" :to="a.to" class="text-xs font-semibold underline">{{ a.cta }}</NuxtLink>
          </li>
        </ul>
      </section>
      <section v-if="overview.signals" class="card p-6 space-y-4">
        <div><h3 class="font-semibold text-gray-900">Resumen operativo</h3><p class="text-xs text-gray-500">Qué hace en la plataforma y qué pendientes la rodean (solo conteos).</p></div>
        <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          <div v-for="m in metrics" :key="m.label" class="rounded-xl border px-4 py-3" :class="m.warn ? 'border-amber-200 bg-amber-50' : 'border-gray-100 bg-gray-50'">
            <p class="text-2xl font-black tabular-nums" :class="m.warn ? 'text-amber-800' : 'text-gray-900'">{{ m.value }}</p>
            <p class="text-xs text-gray-500">{{ m.label }}</p>
          </div>
        </div>
      </section>
      <section class="card p-6 space-y-4">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 class="font-semibold text-gray-900">Tienda</h3>
            <p class="text-xs text-gray-500">Lo que el usuario publica como negocio.</p>
          </div>
          <div class="flex flex-wrap gap-3 text-sm">
            <NuxtLink :to="`/analytics?userId=${overview.user.id}`" class="text-blue-600 hover:underline">Ver Analytics</NuxtLink>
            <NuxtLink :to="`/reports?userId=${overview.user.id}`" class="text-blue-600 hover:underline">Ver Reportes</NuxtLink>
            <a v-if="overview.user.username" :href="`/p/${overview.user.username}`" target="_blank" rel="noopener" class="text-blue-600 hover:underline">Perfil público</a>
          </div>
        </div>
        <template v-if="overview.user.commerce">
          <div class="flex flex-wrap items-center gap-2">
            <p class="text-lg font-bold text-gray-900">{{ overview.user.commerce.name }}</p>
            <span class="badge" :class="storeVisibility.class">{{ storeVisibility.label }}</span>
            <a v-if="overview.user.commerce.slug && storeVisibility.visible" :href="`/loja/${overview.user.commerce.slug}`" target="_blank" rel="noopener" class="text-sm text-blue-600 hover:underline">/loja/{{ overview.user.commerce.slug }}</a>
            <span v-else-if="!overview.user.commerce.slug" class="text-xs text-gray-400">Sin enlace público elegido</span>
          </div>
          <p class="text-xs text-gray-500">{{ [overview.user.commerce.city, overview.user.commerce.state].filter(Boolean).join(', ') || 'Sin ubicación' }}<span v-if="overview.user.commerce.createdAt"> · creada {{ formatDay(overview.user.commerce.createdAt) }}</span></p>
          <div v-if="overview.store" class="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div class="rounded-xl border border-gray-100 bg-gray-50 px-4 py-3"><p class="text-2xl font-black tabular-nums">{{ overview.store.productsCount }}</p><p class="text-xs text-gray-500">Productos</p></div>
            <div class="rounded-xl border border-gray-100 bg-gray-50 px-4 py-3"><p class="text-2xl font-black tabular-nums">{{ overview.store.ordersTotal }}</p><p class="text-xs text-gray-500">Pedidos recibidos</p></div>
            <div class="rounded-xl border border-gray-100 bg-gray-50 px-4 py-3"><p class="text-2xl font-black tabular-nums">{{ overview.store.orders30d }}</p><p class="text-xs text-gray-500">Pedidos (30 días)</p></div>
            <div class="rounded-xl border border-gray-100 bg-gray-50 px-4 py-3"><p class="text-2xl font-black tabular-nums">{{ overview.user.commerce.reviewsCount ? (overview.user.commerce.avgRating ?? 0).toFixed(1) : '—' }}</p><p class="text-xs text-gray-500">Valoración ({{ overview.user.commerce.reviewsCount ?? 0 }})</p></div>
          </div>
        </template>
        <p v-else class="text-sm text-gray-400">Este usuario no tiene una tienda.</p>
      </section>
      <section class="card p-6 space-y-4">
        <div><h3 class="font-semibold text-gray-900">Perfiles funcionales</h3><p class="text-xs text-gray-500">Separados del rol RBAC de la cuenta</p></div>
        <div v-if="overview.user.profiles?.length" class="divide-y divide-gray-100">
          <div v-for="profile in overview.user.profiles || []" :key="profile.id" class="py-3 flex flex-wrap items-center justify-between gap-2">
            <div><p class="font-medium text-sm">{{ profileLabel(profile) }}</p><p class="text-xs text-gray-400">{{ profile.category?.name || 'Sin categoría' }} · {{ profile.subcategory?.name || 'Sin subcategoría' }}</p><p v-if="profile.rejectionReason" class="text-xs text-red-600 mt-1">Motivo: {{ profile.rejectionReason }}</p></div>
            <span class="badge" :class="profile.status === 'ACTIVE' ? 'bg-green-100 text-green-700' : profile.status === 'PENDING' ? 'bg-amber-100 text-amber-700' : 'bg-gray-100 text-gray-600'">{{ PROFILE_STATUS_LABELS[profile.status] ?? profile.status }}</span>
          </div>
        </div>
        <p v-else class="text-sm text-gray-400">No hay perfiles funcionales de negocio registrados.</p>
      </section>
      <section class="card p-6 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3"><div><h3 class="font-semibold text-gray-900">Verificación de identidad (KYC)</h3><p class="text-xs text-gray-500">Documentos protegidos; esta ficha solo muestra datos enmascarados.</p></div><NuxtLink to="/kyc-admin" class="text-sm text-blue-600 hover:underline">Abrir bandeja KYC</NuxtLink></div>
        <div v-if="overview.user.identityVerifications?.length" class="divide-y divide-gray-100">
          <div v-for="item in overview.user.identityVerifications || []" :key="item.id" class="py-3 flex flex-wrap items-center justify-between gap-3">
            <div><p class="text-sm font-medium">{{ item.documentType }} · {{ item.documentNumber }}</p><p class="text-xs text-gray-400">Enviado {{ formatDate(item.createdAt) }}<span v-if="item.reviewedAt"> · Revisado {{ formatDate(item.reviewedAt) }}</span></p><p v-if="item.rejectionReason" class="text-xs text-red-600 mt-1">{{ item.rejectionReason }}</p></div>
            <span class="badge" :class="kycClass(item.status)">{{ kycLabel(item.status) }}</span>
          </div>
        </div>
        <p v-else class="text-sm text-gray-400">El usuario todavía no ha enviado documentos de identidad.</p>
      </section>
      <section class="card p-6 space-y-4">
        <div><h3 class="font-semibold text-gray-900">Actividad administrativa reciente</h3><p class="text-xs text-gray-500">Últimos 30 eventos vinculados al usuario o a su cuenta.</p></div>
        <div v-if="overview.activity?.length" class="divide-y divide-gray-100">
          <div v-for="event in overview.activity || []" :key="event.id" class="py-3 flex flex-wrap justify-between gap-2">
            <div class="min-w-0"><p class="text-sm font-medium text-gray-800">{{ event.summary }}</p><p class="text-xs text-gray-400">{{ event.module }} · {{ event.action }} · {{ event.userRole || 'Sistema' }} {{ event.userEmail ? '· ' + event.userEmail : '' }}</p></div><time class="text-xs text-gray-400">{{ formatDate(event.createdAt) }}</time>
          </div>
        </div>
        <p v-else class="text-sm text-gray-400">No hay eventos administrativos registrados para esta cuenta.</p>
      </section>
    </template>
    <div v-else class="card p-6 text-sm text-amber-700">La API no devolvió una ficha válida. Comprueba el identificador del usuario e inténtalo de nuevo.</div>
    <AccountStatusModal v-model="showStatusModal" :user="overview?.user ?? null" @done="load" />
    <UserPermissionsModal
      v-if="overview?.user"
      :user="overview.user"
      :is-open="showPermissions"
      :show-profile-link="false"
      @close="showPermissions = false"
    />
  </div>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { UserCircleIcon } from '@heroicons/vue/24/outline'
import PageHeader from '~/components/ui/PageHeader.vue'
import { useUsers, type AccountSuspensionReason, type UserAdminOverview } from '~/composables/users/useUsers'
import { useRoleHierarchy } from '~/composables/users/useRoleHierarchy'
import AccountStatusModal from '~/components/admin/users/AccountStatusModal.vue'
import UserPermissionsModal from '~/components/permissions/UserPermissionsModal.vue'
import { ROLE_LABELS, PROFILE_KIND_LABELS } from '~/config/roles.config'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
definePageMeta({ middleware: 'auth' })
const route = useRoute()
const { getAdminOverview } = useUsers()
const overview = ref<UserAdminOverview | null>(null)
const loading = ref(true)
const error = ref<string | null>(null)
let loadSequence = 0
const { canManage } = useRoleHierarchy()
const showStatusModal = ref(false)
const showPermissions = ref(false)
// Lo que un admin debería mirar antes de decidir sobre la cuenta, en orden de gravedad.
const attention = computed(() => {
  const u = overview.value?.user
  const sg = overview.value?.signals
  if (!u) return []
  const out: { text: string; to?: string; cta?: string }[] = []
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
  if (sg?.disputesOpen) out.push({ text: `${plural(sg.disputesOpen, 'disputa abierta', 'disputas abiertas')} con garantía congelada`, to: '/disputes-admin', cta: 'Abrir disputas' })
  if (sg?.reportsAgainstOpen) out.push({ text: `${plural(sg.reportsAgainstOpen, 'reporte sin resolver', 'reportes sin resolver')} sobre lo que publica`, to: '/reports-admin', cta: 'Abrir reportes' })
  if (sg?.statementsOverdue) out.push({ text: `${plural(sg.statementsOverdue, 'estado de cuenta vencido o suspendido', 'estados de cuenta vencidos o suspendidos')}`, to: '/billing-admin?tab=statements', cta: 'Ver cobros' })
  if (u.kycStatus === 'PENDING') out.push({ text: 'Tiene documentos de identidad esperando revisión', to: '/kyc-admin', cta: 'Abrir bandeja KYC' })
  if (!u.emailVerified) out.push({ text: 'Correo sin verificar: no puede crear pedidos ni entregas' })
  if (u.commerce && !u.isActive && u.commerce.isPublic) out.push({ text: 'La cuenta está suspendida: su tienda no se muestra al público mientras tanto' })
  if (u.commerce?.isPublic && u.isActive && overview.value?.store && overview.value.store.productsCount === 0) out.push({ text: 'Tienda pública sin productos', to: '/stores-admin', cta: 'Ver tiendas' })
  return out
})
const metrics = computed(() => {
  const sg = overview.value?.signals
  if (!sg) return []
  return [
    { label: 'Servicios activos', value: sg.servicesActive },
    { label: 'Solicitudes recibidas', value: sg.requestsAsProvider },
    { label: 'Solicitudes sin responder', value: sg.requestsPending, warn: sg.requestsPending > 0 },
    { label: 'Solicitudes hechas', value: sg.requestsAsRequester },
    { label: 'Pedidos hechos', value: sg.ordersAsBuyer },
    { label: 'Reportes que presentó', value: sg.reportsFiled },
    { label: 'Reportes recibidos (abiertos)', value: `${sg.reportsAgainstOpen} / ${sg.reportsAgainstTotal}`, warn: sg.reportsAgainstOpen > 0 },
    { label: 'Disputas abiertas', value: sg.disputesOpen, warn: sg.disputesOpen > 0 },
  ]
})

const PROFILE_STATUS_LABELS: Record<string, string> = {
  ACTIVE: 'Activo', PENDING: 'Pendiente', REJECTED: 'Rechazado', SUSPENDED: 'Suspendido', INACTIVE: 'Inactivo',
}
// Mismos nombres que el listado: Comercio, Freelancer, Trabajador autónomo.
function profileLabel(profile: { type: string; subtype?: string | null }) {
  if (profile.type === 'BUSINESS') return PROFILE_KIND_LABELS.BUSINESS.label
  if (profile.type === 'PROFESSIONAL') {
    return profile.subtype === 'SERVICE_PROVIDER' ? PROFILE_KIND_LABELS.SERVICE_PROVIDER.label : PROFILE_KIND_LABELS.FREELANCER.label
  }
  return profile.subtype ? `${profile.type} · ${profile.subtype}` : profile.type
}
const SUSPENSION_LABELS: Record<AccountSuspensionReason, string> = {
  FRAUD: 'Sospecha de fraude',
  ABUSE: 'Abuso o trato inadecuado a otros usuarios',
  POLICY_VIOLATION: 'Incumplimiento de las normas de la plataforma',
  IDENTITY_ISSUE: 'Problema con la verificación de identidad',
  PAYMENT_ISSUE: 'Problema con pagos o cobros',
  SECURITY: 'Seguridad de la cuenta (posible acceso no autorizado)',
  USER_REQUEST: 'A pedido del propio usuario',
  OTHER: 'Otro motivo',
}
function suspensionLabel(value: AccountSuspensionReason) { return SUSPENSION_LABELS[value] ?? value }
const initials = computed(() => {
  const u = overview.value?.user
  return u ? `${u.firstName?.[0] ?? ''}${u.lastName?.[0] ?? ''}`.toUpperCase() || '?' : '?'
})
// Una tienda se ve en /loja solo si el dueño la dejó pública Y la cuenta está activa.
const storeVisibility = computed(() => {
  const u = overview.value?.user
  if (!u?.commerce) return { label: '', class: '', visible: false }
  if (!u.commerce.isPublic) return { label: 'Tienda oculta (por el dueño)', class: 'bg-gray-100 text-gray-600', visible: false }
  if (!u.isActive) return { label: 'Tienda oculta (cuenta suspendida)', class: 'bg-red-100 text-red-700', visible: false }
  return { label: 'Tienda pública', class: 'bg-green-100 text-green-700', visible: true }
})
function formatDay(value: string) { return new Intl.DateTimeFormat('es-VE', { dateStyle: 'medium' }).format(new Date(value)) }
function formatDate(value: string) { return new Intl.DateTimeFormat('es-VE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) }
function kycLabel(value: string) { return ({ NONE: 'Sin verificar', PENDING: 'Pendiente', APPROVED: 'Aprobado', REJECTED: 'Rechazado' } as Record<string, string>)[value] || value }
function kycClass(value: string) { return value === 'APPROVED' ? 'bg-green-100 text-green-700' : value === 'PENDING' ? 'bg-amber-100 text-amber-700' : value === 'REJECTED' ? 'bg-red-100 text-red-700' : 'bg-gray-100 text-gray-600' }
async function load() {
  const id = Array.isArray(route.params.id) ? route.params.id[0] : route.params.id
  const requestSequence = ++loadSequence

  overview.value = null
  error.value = null
  loading.value = true

  if (typeof id !== 'string' || !id.trim()) {
    error.value = 'No se recibió un identificador de usuario válido.'
    loading.value = false
    return
  }

  try {
    const response = await getAdminOverview(id)

    // Evita dejar la vista vacía si la API responde 204/null o con una
    // estructura incompatible con el contrato de la ficha.
    if (!response || typeof response !== 'object' || !response.user) {
      throw new Error('La API devolvió una respuesta vacía o incompleta para la ficha del usuario.')
    }

    // Normaliza colecciones opcionales para tolerar cuentas antiguas o
    // respuestas parciales sin romper el render de Vue.
    response.user.profiles = Array.isArray(response.user.profiles) ? response.user.profiles : []
    response.user.identityVerifications = Array.isArray(response.user.identityVerifications)
      ? response.user.identityVerifications
      : []
    response.activity = Array.isArray(response.activity) ? response.activity : []

    if (requestSequence === loadSequence) overview.value = response
  } catch (cause) {
    if (requestSequence === loadSequence) {
      error.value = getApiErrorMessage(cause, 'No se pudo cargar la ficha del usuario')
    }
  } finally {
    if (requestSequence === loadSequence) loading.value = false
  }
}

watch(() => route.params.id, load, { immediate: true })
</script>
