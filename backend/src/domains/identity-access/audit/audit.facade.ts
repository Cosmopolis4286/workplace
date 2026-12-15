import type { CreateAuditLogParams } from './audit.service';

/**
 * Contrato público de AuditService para otros dominios que solo necesitan
 * dejar constancia de una acción (fire-and-forget, nunca lanza). No expone
 * la lectura de logs, que es del propio módulo de auditoría.
 */
export interface AuditFacade {
  log(params: CreateAuditLogParams): Promise<void>;
}

export const AUDIT_FACADE = Symbol('AUDIT_FACADE');
