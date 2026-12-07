import { ref, computed } from 'vue'
import { useApi } from '../core/useApi'
import { useUserPreferences } from '../users/useUserPreferences'
import { useDataExport } from '../core/useDataExport'

export type AnalyticsPeriod = 'today' | '7d' | 'week' | '30d' | 'quarter' | '90d' | '1y' | 'custom'
export type CompareWith = 'previous' | 'year' | 'none'

export interface AnalyticsKpis {
  totalRevenue: number
  totalRevenueChange: number | null
  totalOrders: number
  totalOrdersChange: number | null
  avgTicket: number
  avgTicketChange: number | null
  newCustomers: number
  newCustomersChange: number | null
}

export interface ChartData {
  labels: string[]
  values: number[]
}

export interface TopProductsData extends ChartData {
  revenue: number[]
}

export interface OperationalMetrics {
  avgPrepTime: number
  avgDeliveryTime: number
  cancellationRate: number
  cancellations: number
  totalInPeriod: number
}

export interface GrowthMetrics {
  newCustomers: number
  retentionRate: number
  clv: number
  orderFrequency: number
  totalCustomers: number
}

export interface FinancialMetrics {
  grossMargin: number
  avgTicket: number
  totalRevenue: number
  totalOrders: number
  /** Solo presente cuando el usuario es SUPERADMIN/ADMIN (vista de plataforma). */
  activeCommerces?: number
}

export interface PerformanceMetrics {
  operational: OperationalMetrics
  growth: GrowthMetrics
  financial: FinancialMetrics
}

export interface AnalyticsOverview {
  period: AnalyticsPeriod
  compareWith: CompareWith
  dateRange: { from: string; to: string }
  previousDateRange: { from: string; to: string } | null
  kpis: AnalyticsKpis
  revenueTrend: ChartData
  ordersByHour: ChartData
  topProducts: TopProductsData
  customerSegments: ChartData
  performance: PerformanceMetrics
  /** Moneda de los importes (USD por defecto). */
  currency?: string
  /** Qué se cuenta: pedidos (comercio/plataforma) o solicitudes de servicio. */
  kind?: 'orders' | 'requests'
  /** Solo vista de plataforma (admins): comercios con más ventas del período. */
  topCommerces?: { id: string; name: string; revenue: number; orders: number }[]
}

// ─── Global reactive state ────────────────────────────────────────────────────
const overview = ref<AnalyticsOverview | null>(null)
const loading = ref(false)
const error = ref<string | null>(null)

const ANALYTICS_PERIOD_LABELS: Record<AnalyticsPeriod, string> = {
  today: 'Hoy',
  week: 'Esta Semana',
  '7d': 'Últimos 7 días',
  '30d': 'Últimos 30 días',
  quarter: 'Este Trimestre',
  '90d': 'Últimos 90 días',
  '1y': 'Este Año',
  custom: 'Personalizado',
}

export const useAnalytics = () => {
  const { get } = useApi()
  const router = useRouter()
  const { exportCSV } = useDataExport()

  // ─── Computed chart data (Chart.js ready) ──────────────────────────────────

  const revenueChartData = computed(() => {
    if (!overview.value) return null
    const { labels, values } = overview.value.revenueTrend
    return {
      labels,
      datasets: [
        {
          label: `Ingresos (${overview.value.currency ?? 'USD'})`,
          data: values,
          borderColor: '#ef4444',
          backgroundColor: 'rgba(239, 68, 68, 0.1)',
          fill: true,
          tension: 0.4,
          pointBackgroundColor: '#ef4444',
          pointRadius: 3,
        },
      ],
    }
  })

  const ordersHourChartData = computed(() => {
    if (!overview.value) return null
    const { labels, values } = overview.value.ordersByHour
    return {
      labels,
      datasets: [
        {
          label: overview.value.kind === 'requests' ? 'Solicitudes' : 'Pedidos',
          data: values,
          backgroundColor: '#f97316',
          borderRadius: 4,
        },
      ],
    }
  })

  const topProductsChartData = computed(() => {
    if (!overview.value) return null
    const { labels, values } = overview.value.topProducts
    const colors = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#3b82f6']
    return {
      labels,
      datasets: [
        {
          label: overview.value.kind === 'requests' ? 'Solicitudes' : 'Unidades vendidas',
          data: values,
          backgroundColor: colors.slice(0, labels.length),
          borderRadius: 4,
        },
      ],
    }
  })

  const customerSegmentsChartData = computed(() => {
    if (!overview.value) return null
    const { labels, values } = overview.value.customerSegments
    return {
      labels,
      datasets: [
        {
          data: values,
          backgroundColor: ['#eab308', '#f97316', '#6b7280', '#ef4444'],
          borderWidth: 0,
        },
      ],
    }
  })

  const headerStats = computed(() => {
    if (!overview.value) return []
    const { kpis } = overview.value
    return [
      {
        label: 'Ingresos',
        value: formatCurrency(kpis.totalRevenue),
        change: formatChange(kpis.totalRevenueChange),
        changeType: changeType(kpis.totalRevenueChange),
      },
      {
        label: overview.value.kind === 'requests' ? 'Solicitudes' : 'Pedidos',
        value: kpis.totalOrders.toLocaleString('es-VE'),
        change: formatChange(kpis.totalOrdersChange),
        changeType: changeType(kpis.totalOrdersChange),
      },
      {
        label: 'Ticket Promedio',
        value: formatCurrency(kpis.avgTicket),
        change: formatChange(kpis.avgTicketChange),
        changeType: changeType(kpis.avgTicketChange),
      },
      {
        label: 'Nuevos Clientes',
        value: kpis.newCustomers.toLocaleString('es-VE'),
        change: formatChange(kpis.newCustomersChange),
        changeType: changeType(kpis.newCustomersChange),
      },
    ]
  })

  // ─── Computed top products list (for table view) ───────────────────────────

  const topProductsList = computed(() => {
    if (!overview.value) return []
    const { labels, values, revenue } = overview.value.topProducts
    const maxUnits = Math.max(...values, 1)
    return labels.map((name, i) => ({
      name,
      sold: values[i],
      revenue: revenue[i],
      percentage: Math.round((values[i] / maxUnits) * 100),
    }))
  })

  // ─── Helpers ───────────────────────────────────────────────────────────────

  const { formatCurrency: _fmt } = useUserPreferences()
  // Los importes llegan en la moneda del negocio (overview.currency).
  function formatCurrency(n: number): string { return _fmt.value(n, overview.value?.currency ?? 'USD') }

  function formatChange(pct: number | null): string {
    if (pct === null) return '—'
    // Una base casi nula da porcentajes absurdos: se acota.
    if (Math.abs(pct) > 999) return pct > 0 ? '>+999%' : '<-999%'
    return pct >= 0 ? `+${pct}%` : `${pct}%`
  }

  function changeType(pct: number | null): 'increase' | 'decrease' | 'neutral' {
    if (pct === null) return 'neutral'
    return pct >= 0 ? 'increase' : 'decrease'
  }

  function formatDateRange(from: string, to: string): string {
    const f = new Date(from)
    const t = new Date(to)
    const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }
    return `${f.toLocaleDateString('es-MX', opts)} – ${t.toLocaleDateString('es-MX', opts)}`
  }

  // ─── Export ───────────────────────────────────────────────────────────────

  function exportReport() {
    if (!overview.value) return
    // CSV con la tendencia diaria (abre directo en Excel); antes era un JSON.
    const { revenueTrend, currency } = overview.value
    const rows = revenueTrend.labels.map((label, i) => ({
      Fecha: label,
      [`Ingresos (${currency ?? 'USD'})`]: Number(revenueTrend.values[i] ?? 0),
    }))
    exportCSV(`analitica-${overview.value.period}`, rows)
  }

  // ─── Load ─────────────────────────────────────────────────────────────────

  async function loadOverview(
    period: AnalyticsPeriod = '30d',
    compareWith: CompareWith = 'previous',
    dateFrom?: string,
    dateTo?: string,
    userId?: string,
  ) {
    loading.value = true
    error.value = null
    try {
      const params = new URLSearchParams({ period, compareWith })
      if (period === 'custom' && dateFrom && dateTo) {
        params.set('dateFrom', dateFrom)
        params.set('dateTo', dateTo)
      }
      // Solo admins: ver a un usuario concreto (el backend lo ignora para el resto).
      if (userId) params.set('userId', userId)
      const data = await get<AnalyticsOverview>(`/analytics/overview?${params.toString()}`)
      overview.value = data
    } catch (err: any) {
      error.value = err?.message ?? 'Error al cargar los reportes'
      if (err?.status === 401) router.push('/login')
    } finally {
      loading.value = false
    }
  }

  return {
    // state
    overview,
    loading,
    error,
    // computed chart data
    revenueChartData,
    ordersHourChartData,
    topProductsChartData,
    customerSegmentsChartData,
    topProductsList,
    headerStats,
    // helpers
    formatCurrency,
    formatChange,
    formatDateRange,
    // actions
    loadOverview,
    exportReport,
  }
}
