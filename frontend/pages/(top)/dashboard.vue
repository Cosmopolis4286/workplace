<template>
  <div class="space-y-5 sm:space-y-8">
    <!-- Hero Section - Personalizado por Rol -->
    <DashboardHero :config="personalizedHeroConfig" :role-label-override="hybridRoleLabel" />

    <!-- Cola de trabajo del equipo de administración (solo SUPERADMIN/ADMIN) -->
    <WorkQueueWidget v-if="isPlatformAdmin" source="admin-queue" title="Pendientes de revisión" />

    <!-- Qué hacer hoy: lo que espera una acción del vendedor (PROFESIONAL) -->
    <WorkQueueWidget ref="todayQueue" v-else-if="userRole === 'PROFESIONAL'" source="today" title="Qué hacer hoy" />

    <!-- Lo que el cliente tiene en marcha: pedidos, entregas, carreras, solicitudes (NORMAL) -->
    <WorkQueueWidget v-else-if="userRole === 'NORMAL'" source="today" title="Lo que tienes en marcha" hide-when-empty />

    <!-- Quick Actions - Filtradas por rol -->
    <QuickActions :actions="quickActions" />

    <!-- Error Banner -->
    <div v-if="error" class="bg-red-50 border border-red-200 rounded-xl px-4 py-3 flex items-center gap-3">
      <ExclamationTriangleIcon class="h-5 w-5 text-red-500 flex-shrink-0" />
      <span class="text-sm text-red-700">{{ error }}</span>
      <button class="ml-auto text-red-500 hover:text-red-700" @click="loadDashboard()">Reintentar</button>
    </div>

    <!-- Toast -->
    <Teleport to="body">
      <Transition
        enter-active-class="transition ease-out duration-300 transform"
        enter-from-class="opacity-0 translate-y-4"
        enter-to-class="opacity-100 translate-y-0"
        leave-active-class="transition ease-in duration-200 transform"
        leave-from-class="opacity-100 translate-y-0"
        leave-to-class="opacity-0 translate-y-4"
      >
        <div
          v-if="toast.visible"
          class="fixed bottom-6 right-6 z-50 flex items-center gap-3 px-4 py-3 rounded-xl shadow-xl text-white text-sm font-medium"
          :class="{
            'bg-green-600': toast.type === 'success',
            'bg-red-600': toast.type === 'error',
            'bg-amber-500': toast.type === 'warning',
            'bg-blue-600': toast.type === 'info',
          }"
        >
          {{ toast.message }}
        </div>
      </Transition>
    </Teleport>

    <!-- Resumen de actividad personal - Solo NORMAL -->
    <MyActivitySummaryWidget
      v-if="canViewWidget('myOrders')"
      :orders="myOrders"
      :requests="myServiceRequests"
      :loading="loadingMyOrders || loadingMyServiceRequests"
    />

    <!-- Business Health Score: salud general del negocio (Business Shield) -->
    <BusinessHealthWidget v-if="canViewWidget('salesToday') || canViewWidget('activeOrders')" />

    <!-- Purchasing Power: poder adquisitivo operativo (Business Shield) — no aplica a SUPERADMIN/ADMIN, que no tienen Commerce propio -->
    <PurchasingPowerWidget v-if="!isPlatformAdmin && (canViewWidget('salesToday') || canViewWidget('activeOrders'))" />

    <PhoneVerificationNudge />
    <NuxtLink
      to="/invitar"
      class="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-red-100 bg-red-50/60 px-4 py-3 text-sm hover:bg-red-50"
    >
      <span class="font-semibold text-gray-800">👋 Invita a tus vecinos y comercios a Workplace</span>
      <span class="font-bold text-workplace-red whitespace-nowrap">Invitar →</span>
    </NuxtLink>

    <!-- Alertas dinámicas (bajo stock, gastos vencidos, etc.) -->
    <DashboardAlerts v-if="canViewWidget('salesToday') || canViewWidget('activeOrders')" />

    <!-- Sección de Indicadores: header + panel de personalización + grid de KPIs -->
    <div v-if="canViewWidget('salesToday') || canViewWidget('activeOrders')">
      <!-- KPIs Header: título + selector de período + botón personalizar -->
      <div class="flex items-center justify-between mb-3 sm:mb-4 gap-2">
        <h2 class="text-sm sm:text-base font-semibold text-gray-600 flex-shrink-0">Indicadores</h2>
        <div class="flex items-center gap-1.5 sm:gap-2 overflow-x-auto scrollbar-none">
          <!-- Selector de período -->
          <div class="flex gap-1 bg-gray-100 p-1 rounded-lg flex-shrink-0">
            <button
              v-for="p in (['7d', '30d', '90d'] as DashboardPeriod[])"
              :key="p"
              @click="handlePeriodChange(p)"
              class="px-2.5 sm:px-3 py-3 sm:py-1 min-h-[44px] sm:min-h-0 text-xs font-semibold rounded-md transition-colors whitespace-nowrap"
              :class="selectedPeriod === p
                ? 'bg-white text-gray-900 shadow-sm'
                : 'text-gray-500 hover:text-gray-700'"
            >
              {{ PERIOD_LABELS[p] }}
            </button>
          </div>
          <!-- Botón personalizar -->
          <button
            @click="showCustomizePanel = !showCustomizePanel"
            class="flex items-center gap-1.5 px-2.5 sm:px-3 py-3.5 sm:py-1.5 min-w-[44px] justify-center sm:min-w-0 min-h-[44px] sm:min-h-0 text-xs font-semibold rounded-lg border transition-colors flex-shrink-0 whitespace-nowrap"
            :class="showCustomizePanel
              ? 'bg-indigo-100 border-indigo-300 text-indigo-700'
              : 'bg-white border-gray-200 text-gray-500 hover:text-gray-700 hover:border-gray-300'"
          >
            <AdjustmentsHorizontalIcon class="h-3.5 w-3.5" />
            <span class="hidden sm:inline">Personalizar</span>
          </button>
        </div>
      </div>

      <!-- Panel de personalización -->
      <DashboardCustomizePanel
        :open="showCustomizePanel"
        :kpi-items="kpiLayout"
        :widget-name="widgetName"
        @toggle="toggleVisibility"
        @reset="resetLayout"
      />

      <!-- KPIs: scroll horizontal en mobile, grid desde md -->
      <div class="flex md:grid md:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6 overflow-x-auto snap-x snap-mandatory scrollbar-none -mx-4 px-4 sm:mx-0 sm:px-0 pb-1 sm:pb-0">
        <template v-for="item in kpiLayout" :key="item.id">
          <DraggableWidget
            v-if="item.visible && canViewWidget(item.id)"
            :widget-id="item.id"
            class="w-[75%] sm:w-[45%] md:w-auto flex-shrink-0 snap-start md:flex-shrink"
            @drag-swap="reorder"
          >
            <SalesTodayWidget
              v-if="item.id === 'salesToday'"
              :sales="kpis.salesToday"
              :change="kpis.salesTodayChange"
              :label="isPlatformAdmin ? 'GMV Plataforma' : PERIOD_SALES_LABELS[selectedPeriod]"
              :loading="loading"
              :trend="trends?.salesToday ?? []"
            />
            <ActiveOrdersWidget
              v-else-if="item.id === 'activeOrders'"
              :count="kpis.activeOrders"
              :change="kpis.activeOrdersChange"
              :label="isPlatformAdmin ? 'Pedidos activos (todos)' : 'Pedidos activos'"
              :loading="loading"
              :trend="trends?.activeOrders ?? []"
            />
            <ActiveOrdersWidget
              v-else-if="item.id === 'activeServiceRequests'"
              :count="kpis.activeOrders"
              :change="kpis.activeOrdersChange"
              label="Solicitudes activas"
              :loading="loading"
              :trend="trends?.activeOrders ?? []"
            />
            <LowStockWidget
              v-else-if="item.id === 'lowStock'"
              :count="kpis.lowStockProducts"
              :change="kpis.lowStockChange"
              :loading="loading"
              :trend="trends?.lowStock ?? []"
            />
            <NewCustomersWidget
              v-else-if="item.id === 'newCustomers'"
              :count="kpis.newCustomers"
              :change="kpis.newCustomersChange"
              :label="isPlatformAdmin ? 'Usuarios nuevos' : PERIOD_CUSTOMERS_LABELS[selectedPeriod]"
              :trend="trends?.newCustomers ?? []"
              :loading="loading"
            />
          </DraggableWidget>
        </template>
      </div>
    </div>

    <!-- Main Content Grid - Pedidos -->
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <!-- Orders List - Solo si el rol puede verlo -->
      <OrdersListWidget
        v-if="canViewWidget('ordersList')"
        :orders="activeOrders"
        :loading="loading"
        :last-updated="lastUpdated"
        :readonly="isPlatformAdmin"
        @refresh="loadDashboard"
        @view-details="openDetail"
        @status-change="handleStatusChange"
      />

      <!-- My Orders Widget - Para usuarios NORMAL -->
      <MyOrdersWidget
        v-if="canViewWidget('myOrders')"
        :orders="myOrders"
        :loading="loadingMyOrders"
      />

      <!-- My Service Requests Widget - Para usuarios NORMAL -->
      <MyServiceRequestsWidget
        v-if="canViewWidget('myServiceRequests')"
        :requests="myServiceRequests"
        :loading="loadingMyServiceRequests"
      />

      <!-- Provider Service Requests Widget - Para FREELANCER (solicitudes recibidas) -->
      <ProviderServiceRequestsWidget
        v-if="canViewWidget('providerServiceRequests')"
        :requests="providerServiceRequests"
        :loading="loadingProviderServiceRequests"
      />
    </div>

    <!-- Analytics Overview - Solo ADMIN/SUPERADMIN -->
    <AnalyticsOverviewWidget
      v-if="canViewWidget('analyticsOverview')"
      :kpis="{
        avgPrepTime: kpis.avgPrepTime,
        customerSatisfaction: kpis.customerSatisfaction,
        avgDeliveryTime: kpis.avgDeliveryTime,
      }"
      :loading="loading"
      :last-updated="lastUpdated"
    />

    <!-- System Health - Solo SUPERADMIN -->
    <div v-if="canViewWidget('systemHealth')" class="bg-white rounded-2xl border border-gray-100 p-5 sm:p-6">
      <div class="flex items-center gap-2.5 mb-4">
        <div class="flex items-center justify-center w-8 h-8 rounded-full bg-purple-50">
          <ServerIcon class="h-4 w-4 text-purple-600" />
        </div>
        <h3 class="text-sm font-semibold text-gray-900 tracking-tight">Estado del sistema</h3>
      </div>
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div class="text-center">
          <p class="text-lg font-bold text-gray-900">{{ orderStats?.totalOrders ?? '—' }}</p>
          <p class="text-[11px] text-gray-400 font-medium">Pedidos totales</p>
        </div>
        <div class="text-center">
          <p class="text-lg font-bold text-gray-900">{{ kpis.activeOrders }}</p>
          <p class="text-[11px] text-gray-400 font-medium">Pedidos activos</p>
        </div>
        <div class="text-center">
          <p class="text-lg font-bold text-gray-900">{{ orderStats?.cancelledOrders ?? '—' }}</p>
          <p class="text-[11px] text-gray-400 font-medium">Cancelados</p>
        </div>
        <div class="text-center">
          <p class="text-lg font-bold text-gray-900">{{ kpis.newCustomers }}</p>
          <p class="text-[11px] text-gray-400 font-medium">Usuarios nuevos</p>
        </div>
      </div>
      <p class="text-xs text-gray-400 mt-4">
        Actividad agregada de toda la plataforma · {{ lastUpdated ? formatLastUpdated() : 'cargando…' }}
      </p>
    </div>

    <!-- Order Detail Modal -->
    <OrderDetailModal
      :is-open="showDetailModal"
      :order="selectedOrder"
      @close="closeDetail"
      @status-change="handleStatusChange"
      @mark-paid="handleMarkPaid"
    />
  </div>
</template>

<script setup lang="ts">
// Middleware para validar acceso al dashboard
definePageMeta({
  middleware: 'auth'
})

import { ExclamationTriangleIcon, ServerIcon, AdjustmentsHorizontalIcon } from '@heroicons/vue/24/outline'
import { startAdaptiveInterval } from '~/utils/adaptiveInterval'
import { useDataSaver } from '~/composables/core/useDataSaver'
import { useDashboard } from '~/composables/dashboard/useDashboard'
import { useCustomerDashboard } from '~/composables/dashboard/useCustomerDashboard'
import { useFreelancerDashboard } from '~/composables/dashboard/useFreelancerDashboard'
import { useDashboardWidgets } from '~/composables/dashboard/useDashboardWidgets'
import { useDashboardPeriod, type DashboardPeriod } from '~/composables/dashboard/useDashboardPeriod'
import { useDashboardLayout } from '~/composables/dashboard/useDashboardLayout'
import { type Order, type OrderStatus } from '~/composables/catalog/useMerchantOrders'
import DashboardHero from '~/components/dashboard/DashboardHero.vue'
import DashboardAlerts from '~/components/dashboard/DashboardAlerts.vue'
import PhoneVerificationNudge from '~/components/profile/PhoneVerificationNudge.vue'
import WorkQueueWidget from '~/components/dashboard/WorkQueueWidget.vue'
import BusinessHealthWidget from '~/components/dashboard/BusinessHealthWidget.vue'
import PurchasingPowerWidget from '~/components/dashboard/PurchasingPowerWidget.vue'
import DashboardCustomizePanel from '~/components/dashboard/DashboardCustomizePanel.vue'
import DraggableWidget from '~/components/dashboard/DraggableWidget.vue'
import QuickActions from '~/components/dashboard/QuickActions.vue'
import SalesTodayWidget from '~/components/dashboard/widgets/SalesTodayWidget.vue'
import ActiveOrdersWidget from '~/components/dashboard/widgets/ActiveOrdersWidget.vue'
import LowStockWidget from '~/components/dashboard/widgets/LowStockWidget.vue'
import NewCustomersWidget from '~/components/dashboard/widgets/NewCustomersWidget.vue'
import OrdersListWidget from '~/components/dashboard/widgets/OrdersListWidget.vue'
import AnalyticsOverviewWidget from '~/components/dashboard/widgets/AnalyticsOverviewWidget.vue'
import MyOrdersWidget from '~/components/dashboard/widgets/MyOrdersWidget.vue'
import MyServiceRequestsWidget from '~/components/dashboard/widgets/MyServiceRequestsWidget.vue'
import ProviderServiceRequestsWidget from '~/components/dashboard/widgets/ProviderServiceRequestsWidget.vue'
import MyActivitySummaryWidget from '~/components/dashboard/widgets/MyActivitySummaryWidget.vue'
import OrderDetailModal from '~/components/modals/OrderDetailModal.vue'
import { usePageRefresh } from '~/composables/ui/usePageRefresh'

// Dashboard data
const {
  kpis,
  activeOrders,
  orderStats,
  trends,
  loading,
  error,
  lastUpdated,
  loadDashboard,
  updateOrderStatus,
  markOrderPaid,
  formatLastUpdated,
} = useDashboard()

// Selector de período
const { period: selectedPeriod, setPeriod, PERIOD_LABELS, PERIOD_SALES_LABELS, PERIOD_CUSTOMERS_LABELS } = useDashboardPeriod()

function handlePeriodChange(p: DashboardPeriod) {
  setPeriod(p)
  loadDashboard(p)
}

// Layout personalizable
const { kpiLayout, load: loadLayout, toggleVisibility, reorder, reset: resetLayout, widgetName } = useDashboardLayout()
const showCustomizePanel = ref(false)

// Datos del propio usuario NORMAL: pedidos hechos y solicitudes de servicio enviadas
const { myOrders, myServiceRequests, loadingMyOrders, loadingMyServiceRequests, loadCustomerData } = useCustomerDashboard()

// Datos del propio FREELANCER: solicitudes de servicio recibidas como proveedor
const {
  myServiceRequests: providerServiceRequests,
  loadingMyServiceRequests: loadingProviderServiceRequests,
  loadFreelancerData,
} = useFreelancerDashboard()

// Widget visibility by role
const { heroConfig, quickActions, canViewWidget } = useDashboardWidgets()
const { user } = useAuth()
const userRole = computed(() => user.value?.role)

// PROFESIONAL sin Commerce — misma condición con la que el backend elige la
// estrategia de analytics/reportes (HAS_COMMERCE), no accountType. Declarado
// acá (y no más abajo, donde ya existía isFreelancerAccount) porque
// personalizedHeroConfig también lo necesita para el caso híbrido ("opción
// 2": un profesional que vende producto tiene AMBAS capacidades a la vez).
const { hasCapability } = useProfileContext()

// Saludo personalizado para usuarios NORMAL
function timeGreeting() {
  const h = new Date().getHours()
  if (h < 12) return 'Buenos días'
  if (h < 19) return 'Buenas tardes'
  return 'Buenas noches'
}

// Subtítulo con categoría real del usuario (sin mapear textos por rubro —
// funciona para cualquier categoría existente o nueva sin mantenimiento).
// La categoría es ortogonal a la capacidad de negocio: tanto un comercio
// como un profesional independiente pueden ser, por ej., de categoría
// "Comida". Se decide por capacidades (HAS_COMMERCE / HAS_PROFESSIONAL_
// PROFILE), no por accountType — un profesional que vende producto
// ("opción 2") tiene AMBAS a la vez (ver getHeroConfig/HERO_CONFIGS, que ya
// le muestra el panel de Comercio primero mas pierde la mención a que
// también recibe solicitudes de servicio si no se arma el subtítulo acá).
const personalizedHeroConfig = computed(() => {
  if (userRole.value === 'NORMAL') {
    const name = user.value?.firstName
    return {
      ...heroConfig.value,
      title: name ? `${timeGreeting()}, ${name}` : heroConfig.value.title,
      subtitle: 'Aquí tienes un resumen de tu actividad reciente',
    }
  }

  const categoryName = user.value?.category?.name
  if (!categoryName || userRole.value !== 'PROFESIONAL') return heroConfig.value

  const hasCommerce = hasCapability('HAS_COMMERCE')
  const hasProfessionalProfile = hasCapability('HAS_PROFESSIONAL_PROFILE')

  if (hasCommerce && hasProfessionalProfile) {
    return { ...heroConfig.value, subtitle: `Gestiona tu catálogo de ${categoryName} y tus solicitudes de servicio` }
  }
  if (hasProfessionalProfile) {
    return { ...heroConfig.value, subtitle: `Gestión de tus servicios de ${categoryName} y solicitudes de clientes` }
  }
  if (hasCommerce) {
    return { ...heroConfig.value, subtitle: `Bienvenido a tu panel de ${categoryName}` }
  }

  return heroConfig.value
})

// Badge del hero: "Comercio y Profesional Independiente" cuando el usuario
// tiene ambas capacidades a la vez ("opción 2") — HeroConfig.icon es un
// único ícono fijo (BuildingStorefrontIcon o WrenchIcon), insuficiente para
// expresar el caso híbrido. undefined deja que DashboardHero use su label
// derivado del ícono (comportamiento sin cambios para el resto de roles).
const hybridRoleLabel = computed(() => {
  if (userRole.value !== 'PROFESIONAL') return undefined
  const hasCommerce = hasCapability('HAS_COMMERCE')
  const hasProfessionalProfile = hasCapability('HAS_PROFESSIONAL_PROFILE')
  return hasCommerce && hasProfessionalProfile ? 'Comercio y Profesional Independiente' : undefined
})

// Toast
const toast = reactive({
  visible: false,
  type: 'success' as 'success' | 'error' | 'warning' | 'info',
  message: '',
})
let toastTimer: ReturnType<typeof setTimeout>

function showToast(type: typeof toast.type, message: string, duration = 3000) {
  clearTimeout(toastTimer)
  toast.type = type
  toast.message = message
  toast.visible = true
  toastTimer = setTimeout(() => {
    toast.visible = false
  }, duration)
}

// "Qué hacer hoy": se recarga al confirmar un pedido para no mostrar el conteo viejo.
const todayQueue = ref<InstanceType<typeof WorkQueueWidget> | null>(null)

// Order detail modal
const showDetailModal = ref(false)
const selectedOrder = ref<Order | null>(null)

function openDetail(order: Order) {
  selectedOrder.value = order
  showDetailModal.value = true
}

function closeDetail() {
  showDetailModal.value = false
  selectedOrder.value = null
}

// Status transitions
// OrderCard (vía OrdersListWidget) y OrderDetailModal emiten (id, status[, cancelReason]).
// Antes este handler esperaba un objeto { id, status }: recibía solo el id y
// los botones de estado del dashboard no hacían nada.
async function handleStatusChange(id: string, status: OrderStatus, cancelReason?: string) {
  const ok = await updateOrderStatus(id, status, cancelReason)
  if (ok) {
    todayQueue.value?.load()
    const labels: Record<OrderStatus, string> = {
      PENDING: 'Pendiente',
      CONFIRMED: 'Confirmado',
      PREPARING: 'Preparando',
      READY: 'Listo',
      OUT_FOR_DELIVERY: 'En entrega',
      DELIVERED: 'Entregado',
      CANCELLED: 'Cancelado',
    }
    const type = status === 'CANCELLED' ? 'warning' : 'success'
    showToast(type, `Pedido actualizado: ${labels[status]}`)
    if (selectedOrder.value?.id === id) closeDetail()
  } else {
    showToast('error', error.value ?? 'Error al actualizar pedido', 4000)
  }
}

async function handleMarkPaid(id: string) {
  const ok = await markOrderPaid(id)
  if (ok) {
    showToast('success', 'Pago registrado')
    todayQueue.value?.load()
  }
}

// Auto-refresh every 60s
let stopRefresh: (() => void) | null = null
const { intervalFactor } = useDataSaver()

// PROFESIONAL sin Commerce — misma condición con la que el backend elige la
// estrategia de analytics/reportes (HAS_COMMERCE), no accountType.
const isFreelancerAccount = computed(() => user.value?.role === 'PROFESIONAL' && !hasCapability('HAS_COMMERCE'))

// SUPERADMIN/ADMIN no tienen un Commerce propio: widgets como Poder
// Adquisitivo (cesta de compras de UN comercio) no tienen un agregado de
// plataforma con sentido de negocio, así que se ocultan directamente en vez
// de mostrar datos vacíos/erróneos (ver BusinessHealthWidget para el caso
// que sí tiene una vista de plataforma propia).
const isPlatformAdmin = computed(() => userRole.value === 'SUPERADMIN' || userRole.value === 'ADMIN')

// Tirar para refrescar: recarga todo el dashboard (aunque la pestaña esté en segundo plano no aplica: es un gesto).
usePageRefresh(async () => {
  await Promise.all([
    loadDashboard(selectedPeriod.value),
    userRole.value === 'NORMAL' ? loadCustomerData() : null,
    isFreelancerAccount.value ? loadFreelancerData() : null,
  ])
})

onMounted(async () => {
  loadLayout()
  await loadDashboard(selectedPeriod.value)
  // Load customer-specific data for NORMAL users
  if (userRole.value === 'NORMAL') {
    await loadCustomerData()
  }
  // Load provider-specific data (solicitudes recibidas) for FREELANCER accounts
  if (isFreelancerAccount.value) {
    await loadFreelancerData()
  }
  stopRefresh = startAdaptiveInterval(refreshAll, 60_000, intervalFactor)
  document.addEventListener('visibilitychange', onVisible)
})

// Refresco periódico solo con la pestaña a la vista: antes seguía llamando a
// la API cada 60 s desde una pestaña en segundo plano.
function refreshAll() {
  if (document.hidden) return
  lastRefresh = Date.now()
  loadDashboard(selectedPeriod.value)
  if (userRole.value === 'NORMAL') {
    loadCustomerData()
  }
  if (isFreelancerAccount.value) {
    loadFreelancerData()
  }
}

// Al volver a la pestaña, si los datos tienen más de un minuto se actualizan ya.
let lastRefresh = Date.now()
function onVisible() {
  if (!document.hidden && Date.now() - lastRefresh >= 60_000) refreshAll()
}

onUnmounted(() => {
  stopRefresh?.()
  document.removeEventListener('visibilitychange', onVisible)
  clearTimeout(toastTimer)
})
</script>

<style scoped>
.scrollbar-none::-webkit-scrollbar { display: none; }
.scrollbar-none { -ms-overflow-style: none; scrollbar-width: none; }
</style>
