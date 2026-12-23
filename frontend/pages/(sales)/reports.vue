<template>
  <div>
    <PageHeader
      title="Reportes del Negocio"
      :description="platformView
        ? 'Resumen ejecutivo agregado de toda la plataforma: ventas, gastos y equipo de todos los comercios'
        : isFreelancer ? 'Resumen ejecutivo de tus solicitudes de servicio' : 'Resumen ejecutivo de ventas, gastos y equipo'"
      :icon="DocumentChartBarIcon"
      :breadcrumb="[{ label: 'Reportes' }]"
      :stats="headerStats"
    >
      <template #actions>
        <AdminUserPicker v-if="isPlatformAdmin" v-model="targetUser" @update:model-value="refreshAll" />
        <HeaderActionButton :icon="ArrowPathIcon" :loading="anyLoading" :disabled="anyLoading" @click="refreshAll">
          Actualizar
        </HeaderActionButton>
        <HeaderActionButton variant="primary" :icon="ArrowDownTrayIcon" :disabled="anyLoading || !allLoaded" @click="exportAll">
          Exportar Todo
        </HeaderActionButton>
      </template>
    </PageHeader>

    <!-- Error banner -->
    <div v-if="globalError" class="mb-4 p-4 bg-red-50 border border-red-200 rounded-lg flex items-center justify-between">
      <p class="text-red-700 text-sm">{{ globalError }}</p>
      <button class="text-red-500 hover:text-red-700" @click="globalError = null">
        <XMarkIcon class="h-4 w-4" />
      </button>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">

      <!-- ─── Columna principal (2/3) ─────────────────────────────────────── -->
      <div class="lg:col-span-2 space-y-6">
        <DayCloseCard v-if="!isPlatformAdmin && !isFreelancer" />

        <IncomeStatementCard v-if="!isPlatformAdmin" />

        <SalesReportCard
          :is-freelancer="isFreelancer"
          :loading="loadingOrders"
          :stats="orderStats"
          :format-currency="formatCurrency"
          @export="exportJSON('ventas', orderStats)"
        />

        <ExpensesReportCard
          v-if="!isFreelancer"
          :loading="loadingExpenses"
          :stats="expenseStats"
          :format-currency="formatCurrency"
          @export="exportJSON('gastos', expenseStats)"
        />
      </div>

      <!-- ─── Sidebar (1/3) ──────────────────────────────────────────────── -->
      <div class="space-y-6">
        <EmployeesReportCard
          v-if="!isFreelancer"
          :loading="loadingEmployees"
          :stats="employeeStats"
          :forbidden="employeeForbidden"
          @export="exportJSON('empleados', employeeStats)"
        />

        <FinancialHealthCard
          v-if="allLoaded && !isFreelancer"
          :net-margin="netMargin"
          :expense-ratio="expenseRatio"
          :health-emoji="healthEmoji"
          :health-color="healthColor"
          :health-message="healthMessage"
          :format-currency="formatCurrency"
        />

        <!-- Última actualización -->
        <p class="text-xs text-gray-400 text-center">
          Actualizado el {{ formatDate(new Date().toISOString()) }}
        </p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { DocumentChartBarIcon, XMarkIcon, ArrowPathIcon, ArrowDownTrayIcon } from '@heroicons/vue/24/outline'
import PageHeader from '~/components/ui/PageHeader.vue'
import HeaderActionButton from '~/components/ui/HeaderActionButton.vue'
import SalesReportCard from '~/components/reports/SalesReportCard.vue'
import IncomeStatementCard from '~/components/reports/IncomeStatementCard.vue'
import DayCloseCard from '~/components/reports/DayCloseCard.vue'
import ExpensesReportCard from '~/components/reports/ExpensesReportCard.vue'
import EmployeesReportCard from '~/components/reports/EmployeesReportCard.vue'
import FinancialHealthCard from '~/components/reports/FinancialHealthCard.vue'
import AdminUserPicker, { type PickedUser } from '~/components/admin/AdminUserPicker.vue'
import { useApi } from '~/composables/core/useApi'
import { getApiErrorMessage } from '~/composables/core/useApiErrors'
import { useDataExport } from '~/composables/core/useDataExport'
import { useUserPreferences } from '~/composables/users/useUserPreferences'
import { useAuth } from '~/composables/auth/useAuth'

definePageMeta({ middleware: 'auth' })

const { formatCurrency: _fmt } = useUserPreferences()
const { get } = useApi()
const { exportJSON: downloadJSON } = useDataExport()
const { user } = useAuth()
// Un freelancer no tiene Commerce/Expense/Employee: su reporte de negocio
// se basa en ServiceRequest (solicitudes recibidas), no en Order/Expense.
// "Freelancer" acá = PROFESIONAL SIN Commerce: misma condición con la que el
// backend elige la estrategia de datos (HAS_COMMERCE). Un profesional que
// vende producto ("opción 2") tiene Commerce y recibe datos de pedidos.
const { hasCapability } = useProfileContext()
// Admin que mira a un usuario concreto: la forma del reporte la decide el
// backend (summary.isFreelancer), no el rol del admin.
const targetUser = ref<PickedUser | null>(null)
const route = useRoute()
const viewedFreelancer = ref(false)
const isFreelancer = computed(() =>
  isPlatformAdmin.value
    ? viewedFreelancer.value
    : user.value?.role === 'PROFESIONAL' && !hasCapability('HAS_COMMERCE'),
)

// SUPERADMIN/ADMIN no tienen un Commerce propio — GET /reports/summary ya
// les devuelve el mismo contrato pero agregado sobre TODA la plataforma
// (ver BusinessReportsService.getPlatformSummary). Acá solo se ajustan los
// textos para reflejar que son cifras de toda la plataforma, no de "tu negocio".
const isPlatformAdmin = computed(() => user.value?.role === 'SUPERADMIN' || user.value?.role === 'ADMIN')
// Vista de toda la plataforma: admin sin un usuario concreto elegido.
const platformView = computed(() => isPlatformAdmin.value && !targetUser.value)

const loadingOrders    = ref(false)
const loadingExpenses  = ref(false)
const loadingEmployees = ref(false)
const globalError      = ref<string | null>(null)

const orderStats       = ref<any>(null)
const expenseStats     = ref<any>(null)
const employeeStats    = ref<any>(null)
const employeeForbidden = ref(false)

// ─── Computados ───────────────────────────────────────────────────────────────
const anyLoading = computed(() => loadingOrders.value || loadingExpenses.value || loadingEmployees.value)
// allLoaded no requiere empleados: puede no tener permiso y las otras secciones siguen siendo válidas
const allLoaded  = computed(() => !!orderStats.value || !!expenseStats.value)

const netMargin = computed(() => {
  const income = orderStats.value?.totalRevenue ?? 0
  const expenses = expenseStats.value?.totalMonthly ?? 0
  return income - expenses
})

const expenseRatio = computed(() => {
  const income = orderStats.value?.totalRevenue ?? 0
  const expenses = expenseStats.value?.totalMonthly ?? 0
  if (!income) return 0
  return Math.round((expenses / income) * 100)
})

const healthEmoji = computed(() => {
  if (netMargin.value < 0 || expenseRatio.value > 90) return '🔴'
  if (expenseRatio.value > 70) return '🟡'
  return '🟢'
})

const healthColor = computed(() => {
  if (netMargin.value < 0 || expenseRatio.value > 90) return 'bg-red-50'
  if (expenseRatio.value > 70) return 'bg-yellow-50'
  return 'bg-green-50'
})

const healthMessage = computed(() => {
  if (netMargin.value < 0) return 'Los gastos superan los ingresos. Revisa el presupuesto.'
  if (expenseRatio.value > 90) return 'Ratio de gastos muy elevado. Considera reducir costos.'
  if (expenseRatio.value > 70) return 'Ratio de gastos moderado. Monitorea de cerca.'
  return 'Finanzas en buen estado. Sigue así.'
})

const headerStats = computed(() => {
  if (isFreelancer.value) {
    return [
      { label: 'Ingresos',    value: formatCurrency(orderStats.value?.totalRevenue) },
      { label: 'Ticket prom.', value: formatCurrency(orderStats.value?.avgTicket) },
      { label: 'Solicitudes', value: String(orderStats.value?.total ?? '—') },
      { label: 'Activas',     value: String(orderStats.value?.active ?? '—') },
    ]
  }
  return [
    { label: 'Ingresos',   value: formatCurrency(orderStats.value?.totalRevenue) },
    { label: 'Gastos mes', value: formatCurrency(expenseStats.value?.totalMonthly) },
    { label: 'Empleados',  value: String(employeeStats.value?.total ?? '—') },
    { label: 'Margen',     value: formatCurrency(netMargin.value) },
  ]
})

// ─── Helpers ──────────────────────────────────────────────────────────────────
// Los importes están en la moneda del negocio (USD por defecto) y se
// convierten a la que el usuario eligió ver.
function formatCurrency(value: number | undefined | null) {
  if (value === undefined || value === null) return '—'
  return _fmt.value(value, orderStats.value?.currency ?? 'USD')
}

// Pedidos (comercio) y solicitudes (profesional sin comercio) llegan con
// nombres distintos. Se unifican para que ambas tarjetas lean lo mismo; antes
// la tarjeta de un comercio leía campos que no existían y mostraba "—" y 0.
// Todo es del mes calendario (period), igual que los gastos del mes.
function normalizeOrderStats(o: any) {
  if (!o) return o
  if (o.totalOrders === undefined) {
    return { ...o, completed: o.completedThisMonth ?? 0 }
  }
  return {
    total: o.totalOrders,
    active: o.activeOrders,
    completed: o.monthlyCompletedOrders ?? 0,
    cancelled: o.cancelledOrders,
    totalRevenue: o.monthlyRevenue,
    avgTicket: o.avgTicket,
    previousRevenue: o.previousMonthlyRevenue,
    currency: o.currency,
    period: o.period,
    unpaid: o.unpaid,
  }
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('es', {
    day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
  })
}

function exportJSON(name: string, data: any) {
  if (!data) return
  downloadJSON(`reporte-${name}`, data)
}

function exportAll() {
  if (isFreelancer.value) {
    exportJSON('completo', {
      generatedAt: new Date().toISOString(),
      solicitudes: orderStats.value,
    })
    return
  }
  exportJSON('completo', {
    generatedAt: new Date().toISOString(),
    ventas: orderStats.value,
    gastos: expenseStats.value,
    empleados: employeeStats.value,
    resumen: {
      margenNeto: netMargin.value,
      ratioGastosIngresos: `${expenseRatio.value}%`,
      saludFinanciera: healthEmoji.value === '🟢' ? 'buena' : healthEmoji.value === '🟡' ? 'moderada' : 'crítica',
    },
  })
}

// ─── Fetch ────────────────────────────────────────────────────────────────────
// Un solo endpoint agregador (GET /reports/summary, protegido por
// reports:view) reemplaza las 3 llamadas separadas que antes orquestaba
// este componente — el backend decide qué incluir según isFreelancer y
// omite "employees" en vez de fallar si el usuario no tiene employees:view,
// mismo comportamiento que antes vivía acá (employeeForbidden).
interface ReportsSummary {
  isFreelancer: boolean
  orders: any
  expenses: any
  employees: any
}

async function refreshAll() {
  globalError.value = null
  employeeForbidden.value = false
  loadingOrders.value = true
  loadingExpenses.value = true
  loadingEmployees.value = true
  try {
    const query = targetUser.value ? `?userId=${encodeURIComponent(targetUser.value.id)}` : ''
    const summary = await get<ReportsSummary>(`/reports/summary${query}`)
    viewedFreelancer.value = summary.isFreelancer
    orderStats.value = normalizeOrderStats(summary.orders)
    expenseStats.value = summary.expenses
    employeeStats.value = summary.employees
    if (!summary.isFreelancer && summary.employees === null) employeeForbidden.value = true
  } catch (e: any) {
    globalError.value = getApiErrorMessage(e, 'Error al cargar el reporte')
  } finally {
    loadingOrders.value = false
    loadingExpenses.value = false
    loadingEmployees.value = false
  }
}

onMounted(async () => {
  // Llegando desde la ficha de un usuario (?userId=): admin viendo a esa persona.
  const qid = route.query.userId
  if (isPlatformAdmin.value && typeof qid === 'string' && qid) {
    try {
      targetUser.value = await get<PickedUser>(`/users/${encodeURIComponent(qid)}`)
    } catch { /* si no existe, se muestra la vista de plataforma */ }
  }
  refreshAll()
})
</script>
