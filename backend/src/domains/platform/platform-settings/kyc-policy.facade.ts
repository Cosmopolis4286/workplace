import type { KycStatus } from '@prisma/client';
import type { KycPolicyOperation } from './platform-settings.service';

/**
 * Contrato público de KycPolicyService para otros dominios que operan en
 * nombre de un usuario fuera de una request HTTP (p. ej. el bot de Telegram,
 * donde no corre KycApprovedGuard) y deben aplicar la misma política.
 */
export const KYC_POLICY_FACADE = Symbol('KYC_POLICY_FACADE');

export interface KycPolicyFacade {
  evaluateForUser(
    operation: KycPolicyOperation,
    subject: {
      authenticated: boolean;
      phoneVerified?: boolean;
      kycStatus?: KycStatus;
    },
    userId?: string
  ): Promise<{ allowed: boolean; reason?: string | null }>;
}
