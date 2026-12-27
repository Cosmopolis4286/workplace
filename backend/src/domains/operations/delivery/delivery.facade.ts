/**
 * Contrato público de DeliveryService para otros dominios (p. ej. el catálogo,
 * que debe cancelar la entrega de un pedido cancelado) sin importar el servicio.
 */
export const DELIVERY_FACADE = Symbol('DELIVERY_FACADE');

export interface DeliveryFacade {
  /**
   * Cancela la entrega ligada a un pedido de catálogo (si existe y sigue
   * abierta), libera al repartidor y le avisa. No hace nada si no hay entrega
   * o ya está cerrada; nunca lanza.
   */
  cancelForCatalogOrder(
    catalogOrderId: string,
    reason: string
  ): Promise<{ cancelled: boolean }>;
}
