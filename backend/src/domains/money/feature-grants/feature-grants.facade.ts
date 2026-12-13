/**
 * Contrato para otros dominios que consultan o consumen funciones incluidas
 * en el plan del usuario (sin importar el servicio concreto).
 */
export interface FeatureGrantsFacade {
  hasFeature(userId: string, featureKey: string): Promise<boolean>;
  /** true si la función estaba activa y se descontó un uso (o es ilimitada). */
  consumeUsage(userId: string, featureKey: string): Promise<boolean>;
}

export const FEATURE_GRANTS_FACADE = Symbol('FEATURE_GRANTS_FACADE');
