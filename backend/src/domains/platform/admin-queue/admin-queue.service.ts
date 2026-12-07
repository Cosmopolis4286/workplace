import { Inject, Injectable } from '@nestjs/common';
import { KycStatus, Role } from '@prisma/client';
import { appConfig } from '../../../config/app-config';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  PERMISSIONS_FACADE,
  PermissionsFacade,
} from '../../identity-access/permissions/permissions.facade';

export interface AdminQueueItem {
  key: string;
  label: string;
  hint: string;
  count: number;
  /** Fecha del pendiente más antiguo: cuánto lleva esperando alguien. */
  oldestAt: string | null;
  to: string;
}

interface Source {
  key: string;
  label: string;
  hint: string;
  to: string;
  /** Permiso que exige la acción; null = basta el rol de administración. */
  permission: string | null;
  /** true = solo SUPERADMIN (la pantalla de destino no admite a otros). */
  superOnly?: boolean;
  enabled?: () => boolean;
  query: () => Promise<{ count: number; oldest: Date | null }>;
}

/**
 * Cola de trabajo del equipo de administración: qué espera revisión y desde
 * cuándo. Solo cuenta lo que ese admin puede abrir (mismo permiso y mismos
 * interruptores que la pantalla de destino), para que el dashboard no
 * anuncie trabajo que luego le responde 403.
 */
@Injectable()
export class AdminQueueService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(PERMISSIONS_FACADE) private readonly permissions: PermissionsFacade
  ) {}

  private async pending(
    model:
      | 'manualPaymentReport'
      | 'walletWithdrawalRequest'
      | 'usageCreditPurchase'
      | 'identityVerification'
      | 'rideDriverProfile'
      | 'proposedCategory'
      | 'escrowDispute'
      | 'report'
      | 'systemLog'
      | 'externalPaymentWebhookEvent',
    where: Record<string, unknown>
  ) {
    const delegate = (this.prisma as any)[model];
    // Los eventos de webhook se fechan por recepción, el resto por creación.
    const dateField =
      model === 'externalPaymentWebhookEvent' ? 'receivedAt' : 'createdAt';
    const [count, first] = await Promise.all([
      delegate.count({ where }),
      delegate.findFirst({
        where,
        orderBy: { [dateField]: 'asc' },
        select: { [dateField]: true },
      }),
    ]);
    return { count, oldest: (first?.[dateField] as Date | undefined) ?? null };
  }

  private sources(): Source[] {
    return [
      {
        key: 'kyc',
        label: 'Verificaciones de identidad',
        hint: 'Documentos enviados esperando revisión',
        to: '/kyc-admin',
        permission: null,
        query: () =>
          this.pending('identityVerification', { status: KycStatus.PENDING }),
      },
      {
        key: 'payments',
        label: 'Pagos por verificar',
        hint: 'Comisiones y garantías reportadas por pagar',
        to: '/billing-admin?tab=payments',
        permission: 'billing_admin:view',
        query: () =>
          this.pending('manualPaymentReport', { status: 'SUBMITTED' }),
      },
      {
        key: 'withdrawals',
        label: 'Retiros por pagar',
        hint: 'Solicitudes de retiro de billetera pendientes',
        to: '/billing-admin?tab=withdrawals',
        permission: 'billing_admin:view',
        enabled: appConfig.features.protectedPayments,
        query: () =>
          this.pending('walletWithdrawalRequest', { status: 'PENDING' }),
      },
      {
        key: 'credits',
        label: 'Compras de créditos',
        hint: 'Pagos de créditos de uso por acreditar',
        to: '/billing-admin?tab=credits',
        permission: 'billing_admin:view',
        enabled: appConfig.features.usageCredits,
        query: () =>
          this.pending('usageCreditPurchase', { status: 'SUBMITTED' }),
      },
      {
        key: 'webhooks',
        label: 'Eventos de pago fallidos',
        hint: 'Notificaciones de proveedores de pago que no se pudieron procesar',
        to: '/billing-admin?tab=webhooks',
        permission: 'billing_admin:view',
        enabled: appConfig.features.protectedPayments,
        query: () =>
          this.pending('externalPaymentWebhookEvent', { status: 'FAILED' }),
      },
      {
        key: 'disputes',
        label: 'Disputas abiertas',
        hint: 'Garantías congeladas hasta que alguien resuelva',
        to: '/disputes-admin',
        permission: null,
        enabled: appConfig.features.protectedPayments,
        query: () => this.pending('escrowDispute', { status: 'OPEN' }),
      },
      {
        key: 'rideDrivers',
        label: 'Conductores por aprobar',
        hint: 'Vehículo y licencia esperando revisión',
        to: '/ride-drivers-admin',
        permission: null,
        query: () => this.pending('rideDriverProfile', { status: 'PENDING' }),
      },
      {
        key: 'categories',
        label: 'Categorías propuestas',
        hint: 'Propuestas de usuarios por aprobar',
        to: '/proposed-categories-admin',
        permission: 'categories_user:manage',
        query: () => this.pending('proposedCategory', { status: 'PENDING' }),
      },
      {
        key: 'reports',
        label: 'Reportes de usuarios',
        hint: 'Problemas reportados sin resolver',
        to: '/reports-admin',
        permission: null,
        query: () =>
          this.pending('report', {
            status: { in: ['PENDING', 'IN_REVIEW'] },
          }),
      },
      {
        key: 'systemErrors',
        label: 'Errores del sistema (24 h)',
        hint: 'Fallos registrados por la plataforma en el último día',
        to: '/logs?level=ERROR',
        permission: null,
        superOnly: true,
        query: () =>
          this.pending('systemLog', {
            level: 'ERROR',
            createdAt: { gte: new Date(Date.now() - 24 * 3_600_000) },
          }),
      },
    ];
  }

  async getQueue(user: { id: string; role: Role }): Promise<AdminQueueItem[]> {
    const visible: Source[] = [];
    for (const s of this.sources()) {
      if (s.enabled && !s.enabled()) continue;
      if (s.superOnly && user.role !== Role.SUPERADMIN) continue;
      if (
        s.permission &&
        user.role !== Role.SUPERADMIN &&
        !(await this.permissions.hasEffectivePermission(
          user.id,
          user.role,
          s.permission
        ))
      ) {
        continue;
      }
      visible.push(s);
    }
    const results = await Promise.all(visible.map((s) => s.query()));
    return visible
      .map((s, i) => ({
        key: s.key,
        label: s.label,
        hint: s.hint,
        count: results[i].count,
        oldestAt: results[i].oldest?.toISOString() ?? null,
        to: s.to,
      }))
      .sort((a, b) => {
        // Lo más antiguo primero; lo vacío al final.
        if (!a.count !== !b.count) return a.count ? -1 : 1;
        return (a.oldestAt ?? '').localeCompare(b.oldestAt ?? '');
      });
  }
}
