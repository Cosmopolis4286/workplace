import { caracasYmd } from './caracas-date.util';
// Señales de confianza de un negocio o profesional. Son estados DISTINTOS y se
// muestran por separado: un teléfono confirmado no garantiza que una operación
// vaya a salir bien, y un historial no verifica una identidad.

/** Operaciones cerradas mínimas para mostrar «con historial». */
export const TRUST_HISTORY_MIN = 3;
/** Días sin tocar el catálogo a partir de los cuales se avisa que puede estar desactualizado. */
export const STALE_CATALOG_DAYS = 14;

export interface TrustSignals {
  /** El dueño confirmó su teléfono. */
  phoneVerified: boolean;
  /** Identidad revisada por la plataforma (KYC aprobado). */
  identityVerified: boolean;
  /** Operaciones cerradas (pedidos y servicios). */
  completedOperations: number;
  /** Tiene historial suficiente para mostrarlo. */
  hasHistory: boolean;
}

/** Ventana en que las ventas de mostrador cuentan para la confianza. */
export const COUNTER_SALE_TRUST_DAYS = 90;

/**
 * Días distintos (hora de Caracas) con al menos una venta de mostrador.
 * Son ventas que anota el propio dueño, así que cuentan como máximo una por
 * día: anotar 50 ventas el mismo día no infla la insignia.
 */
export function countSaleDays(soldAt: Date[]): number {
  return new Set(soldAt.map((d) => caracasYmd(d))).size;
}

export function buildTrust(input: {
  phoneVerifiedAt?: Date | null;
  kycStatus?: string | null;
  completedOperations: number;
}): TrustSignals {
  const completed = Math.max(0, input.completedOperations);
  return {
    phoneVerified: !!input.phoneVerifiedAt,
    identityVerified: input.kycStatus === 'APPROVED',
    completedOperations: completed,
    hasHistory: completed >= TRUST_HISTORY_MIN,
  };
}

export interface CatalogFreshness {
  /** Última actualización del catálogo (null si no hay productos). */
  updatedAt: Date | null;
  /** Lleva demasiado sin actualizarse: la disponibilidad puede haber cambiado. */
  stale: boolean;
}

export function catalogFreshness(
  updatedAt: Date | null | undefined,
  now = new Date()
): CatalogFreshness {
  if (!updatedAt) return { updatedAt: null, stale: false };
  const ageDays = (now.getTime() - updatedAt.getTime()) / 86_400_000;
  return { updatedAt, stale: ageDays > STALE_CATALOG_DAYS };
}
