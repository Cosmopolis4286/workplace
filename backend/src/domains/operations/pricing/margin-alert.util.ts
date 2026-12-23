// Alerta de margen: un producto está «en riesgo» cuando su precio ya no cubre
// el costo de reposición con el margen mínimo del comercio. Pasa sin que nadie
// toque nada: el proveedor sube y el precio de venta se queda atrás.

export interface MarginInput {
  price: number;
  /** Costo de reposición efectivo (promedio de compras recientes o histórico). */
  costUsd: number;
  minMarginPct: number;
}

export interface MarginEvaluation {
  /** Margen actual sobre el precio, en % con un decimal; null si el precio es 0. */
  marginPct: number | null;
  /** Precio que devuelve el margen mínimo: costo / (1 − margen). */
  minPrice: number;
  belowMin: boolean;
  /** Cuánto falta subir el precio para llegar al mínimo (≥ 0). */
  gapUsd: number;
}

export function evaluateMargin(i: MarginInput): MarginEvaluation {
  const fraction = i.minMarginPct / 100;
  // Margen ≥ 100 % es inalcanzable: no se alerta por algo imposible de cumplir.
  const minPrice =
    fraction >= 1
      ? Infinity
      : Math.round((i.costUsd / (1 - fraction)) * 100) / 100;
  const marginPct =
    i.price > 0
      ? Math.round(((i.price - i.costUsd) / i.price) * 1000) / 10
      : null;
  const belowMin =
    i.costUsd > 0 && Number.isFinite(minPrice) && i.price < minPrice;
  return {
    marginPct,
    minPrice,
    belowMin,
    gapUsd: belowMin ? Math.round((minPrice - i.price) * 100) / 100 : 0,
  };
}
