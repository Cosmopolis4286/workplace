import { QueryAnalyticsDto } from '../dto/query-analytics.dto';

export interface AnalyticsDashboardTrends {
  labels: string[];
  salesToday: number[];
  activeOrders: number[];
  newCustomers: number[];
  lowStock: (number | null)[];
}

interface LabeledSeries {
  labels: string[];
  values: number[];
}

export interface AnalyticsOverview {
  /** Moneda de todos los importes de la respuesta (la del comercio; USD si no aplica). */
  currency: string;
  /** Qué cuenta la pantalla: pedidos (comercio) o solicitudes de servicio. */
  kind: 'orders' | 'requests';
  period: string;
  compareWith: string;
  dateRange: { from: string; to: string };
  previousDateRange: { from: string; to: string } | null;
  kpis: {
    totalRevenue: number;
    totalRevenueChange: number | null;
    totalOrders: number;
    totalOrdersChange: number | null;
    avgTicket: number;
    avgTicketChange: number | null;
    newCustomers: number;
    newCustomersChange: number | null;
  };
  revenueTrend: LabeledSeries;
  ordersByHour: LabeledSeries;
  topProducts: LabeledSeries & { revenue: number[] };
  customerSegments: LabeledSeries;
  performance: {
    operational: {
      avgPrepTime: number;
      avgDeliveryTime: number;
      cancellationRate: number;
      cancellations: number;
      totalInPeriod: number;
    };
    growth: {
      newCustomers: number;
      retentionRate: number;
      clv: number;
      orderFrequency: number;
      totalCustomers: number;
    };
    financial: {
      grossMargin: number;
      avgTicket: number;
      totalRevenue: number;
      totalOrders: number;
      /** Solo en la vista de plataforma: comercios con pedidos en el período. */
      activeCommerces?: number;
    };
  };
  /** Solo en la vista de plataforma: comercios con más ventas del período. */
  topCommerces?: {
    id: string;
    name: string;
    revenue: number;
    orders: number;
  }[];
}

/**
 * Contrato único de analytics para ambos tipos de cuenta. Antes de este
 * Strategy, AnalyticsService tenía dos pipelines paralelos completos
 * (getOverview/getFreelancerOverview, getDashboardTrends/
 * getFreelancerDashboardTrends) que podían divergir silenciosamente en la
 * forma de la respuesta — esta interfaz hace esa forma explícita.
 */
export interface AnalyticsAccountStrategy {
  getOverview(
    userId: string,
    dto: QueryAnalyticsDto
  ): Promise<AnalyticsOverview>;
  getDashboardTrends(userId: string): Promise<AnalyticsDashboardTrends>;
}
