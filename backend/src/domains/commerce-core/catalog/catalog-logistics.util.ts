import { haversineDistanceMeters } from '../../../common/utils/geo.util';

export interface LogisticsCandidate {
  id: string;
  openNow: boolean | null;
  avgPrepTime?: number | null;
  avgDeliveryTime?: number | null;
  latitude?: number | null;
  longitude?: number | null;
  createdAt?: Date;
}

/** Tiempo estimado hasta tener el pedido: preparación + entrega, en minutos. */
export function estimatedMinutes(c: LogisticsCandidate): number {
  return (c.avgPrepTime ?? 20) + (c.avgDeliveryTime ?? 30);
}

/** Metros entre el comprador y la tienda; `null` si falta alguna coordenada. */
export function distanceMeters(
  from: { lat: number; lng: number } | null,
  c: LogisticsCandidate
): number | null {
  if (!from || c.latitude == null || c.longitude == null) return null;
  return haversineDistanceMeters(from, { lat: c.latitude, lng: c.longitude });
}

const openRank = (c: LogisticsCandidate) => (c.openNow === false ? 1 : 0);

/**
 * Orden por logística, igual de determinista que el resto de la búsqueda:
 * las tiendas cerradas van al final y, dentro de cada grupo, gana la métrica
 * (más rápido o más cerca). Lo que no tiene dato (sin coordenadas) va después
 * de lo que sí lo tiene; el desempate es lo más nuevo y luego el id.
 */
export function sortByLogistics<T extends LogisticsCandidate>(
  items: T[],
  mode: 'fastest' | 'nearest',
  from: { lat: number; lng: number } | null
): T[] {
  const metric = (c: T): number | null =>
    mode === 'fastest' ? estimatedMinutes(c) : distanceMeters(from, c);

  return [...items].sort((a, b) => {
    const byOpen = openRank(a) - openRank(b);
    if (byOpen) return byOpen;

    const ma = metric(a);
    const mb = metric(b);
    if (ma !== mb) {
      if (ma === null) return 1;
      if (mb === null) return -1;
      return ma - mb;
    }
    const byDate =
      (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0);
    return byDate || a.id.localeCompare(b.id);
  });
}
