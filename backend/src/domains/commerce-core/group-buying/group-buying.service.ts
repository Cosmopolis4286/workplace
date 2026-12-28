import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Inject,
} from '@nestjs/common';
import { assertBusinessText } from '../../../common/utils/business-text.util';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  PLATFORM_FEES_FACADE,
  PlatformFeesFacade,
} from '../../money/platform-fees/platform-fees.facade';
import {
  NOTIFICATIONS_FACADE,
  type NotificationsFacade,
} from '../../engagement/notifications/notifications.facade';
import { CreateCampaignDto } from './dto/create-campaign.dto';
import { CreatePledgeDto } from './dto/create-pledge.dto';
import {
  GroupBuyingCampaignStatus,
  FeeTransactionType,
  Prisma,
} from '@prisma/client';

const MAX_CAMPAIGN_DAYS = 90;
const MAX_OPEN_CAMPAIGNS_PER_ORGANIZER = 5;
// Una campaña OPEN que superó su plazo y el organizador no resolvió se cancela sola.
export const STALE_CAMPAIGN_DAYS = 7;

interface PriceTier {
  minQuantity: number;
  unitPrice: number;
}

@Injectable()
export class GroupBuyingService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(PLATFORM_FEES_FACADE)
    private readonly platformFees: PlatformFeesFacade,
    @Inject(NOTIFICATIONS_FACADE)
    private readonly notifications: NotificationsFacade,
    @Inject('AUDIT_SERVICE')
    private readonly audit: { log(p: Record<string, unknown>): Promise<void> }
  ) {}

  // Avisar nunca debe romper la operación de la campaña.
  private safeNotify(fn: () => Promise<unknown>) {
    Promise.resolve()
      .then(fn)
      .catch(() => undefined);
  }

  // ── Campañas ─────────────────────────────────────────────────────────────────

  async createCampaign(organizerId: string, dto: CreateCampaignDto) {
    assertBusinessText(dto.title, dto.description);
    const sortedTiers = [...dto.priceTiers].sort(
      (a, b) => a.minQuantity - b.minQuantity
    );
    for (let i = 1; i < sortedTiers.length; i++) {
      if (sortedTiers[i].minQuantity === sortedTiers[i - 1].minQuantity) {
        throw new BadRequestException(
          'No puede haber dos tramos de precio con la misma cantidad mínima'
        );
      }
    }
    // Más volumen nunca debe costar más: el precio no puede subir entre tramos.
    for (let i = 1; i < sortedTiers.length; i++) {
      if (sortedTiers[i].unitPrice > sortedTiers[i - 1].unitPrice) {
        throw new BadRequestException(
          'El precio por unidad no puede subir al aumentar la cantidad mínima'
        );
      }
    }
    const deadline = new Date(dto.deadline);
    if (deadline <= new Date()) {
      throw new BadRequestException('La fecha límite debe ser futura');
    }
    if (deadline.getTime() - Date.now() > MAX_CAMPAIGN_DAYS * 86_400_000) {
      throw new BadRequestException(
        `La fecha límite no puede superar los ${MAX_CAMPAIGN_DAYS} días`
      );
    }
    if (!/^[A-Za-z]{3,10}$/.test(dto.currencyCode)) {
      throw new BadRequestException('Código de moneda inválido');
    }
    // Tope de campañas abiertas por organizador: evita inundar el listado.
    const openCount = await this.prisma.groupBuyingCampaign.count({
      where: { organizerId, status: GroupBuyingCampaignStatus.OPEN },
    });
    if (openCount >= MAX_OPEN_CAMPAIGNS_PER_ORGANIZER) {
      throw new BadRequestException(
        `Ya tienes ${MAX_OPEN_CAMPAIGNS_PER_ORGANIZER} campañas abiertas. Cierra o cancela alguna antes de crear otra`
      );
    }

    return this.prisma.groupBuyingCampaign.create({
      data: {
        organizerId,
        title: dto.title.trim(),
        description: dto.description?.trim() || undefined,
        unit: dto.unit.trim(),
        currencyCode: dto.currencyCode.toUpperCase(),
        priceTiers: sortedTiers as any,
        deadline,
      },
    });
  }

  async listOpen(viewer?: { userId: string; commerceId?: string }) {
    const campaigns = await this.prisma.groupBuyingCampaign.findMany({
      where: {
        status: GroupBuyingCampaignStatus.OPEN,
        deadline: { gt: new Date() },
      },
      include: {
        organizer: { select: { id: true, firstName: true, lastName: true } },
        pledges: {
          where: { cancelled: false },
          select: { quantity: true, commerceId: true },
        },
      },
      orderBy: { deadline: 'asc' },
    });

    return campaigns.map((c) => this.withViewer(c, viewer));
  }

  // Campañas que el usuario organiza (todos los estados) y aquellas donde su
  // comercio tiene o tuvo un compromiso.
  async listMine(viewer: { userId: string; commerceId?: string }) {
    const include = {
      organizer: { select: { id: true, firstName: true, lastName: true } },
      pledges: {
        select: { quantity: true, commerceId: true, cancelled: true },
      },
    } as const;
    const [organized, joined] = await Promise.all([
      this.prisma.groupBuyingCampaign.findMany({
        where: { organizerId: viewer.userId },
        include,
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      viewer.commerceId
        ? this.prisma.groupBuyingCampaign.findMany({
            where: {
              organizerId: { not: viewer.userId },
              pledges: { some: { commerceId: viewer.commerceId } },
            },
            include,
            orderBy: { createdAt: 'desc' },
            take: 100,
          })
        : Promise.resolve([]),
    ]);
    return {
      organized: organized.map((c) => this.withViewer(c, viewer)),
      joined: joined.map((c) => this.withViewer(c, viewer)),
    };
  }

  private withViewer<
    T extends {
      organizerId: string;
      priceTiers: unknown;
      pledges: Array<{
        quantity: number;
        commerceId: string;
        cancelled?: boolean;
      }>;
    },
  >(campaign: T, viewer?: { userId: string; commerceId?: string }) {
    const computed = this.withComputedFields(campaign);
    const mine = viewer?.commerceId
      ? campaign.pledges.find(
          (p) => p.commerceId === viewer.commerceId && p.cancelled !== true
        )
      : undefined;
    // Los compromisos de otros comercios no salen de aquí (solo el agregado).
    const { pledges: _pledges, ...rest } = computed;
    return {
      ...rest,
      isOrganizer: viewer ? campaign.organizerId === viewer.userId : false,
      myPledgeQuantity: mine?.quantity ?? null,
      pledgesCount: computed.pledges.filter((p) => p.cancelled !== true).length,
    };
  }

  // El organizador ve todos los compromisos; cualquier otro comercio solo el
  // suyo (antes cualquier usuario veía nombre y cantidad de la competencia).
  async getCampaign(
    id: string,
    viewer?: { userId: string; commerceId?: string }
  ) {
    const campaign = await this.prisma.groupBuyingCampaign.findUnique({
      where: { id },
      include: {
        organizer: { select: { id: true, firstName: true, lastName: true } },
        pledges: {
          include: { commerce: { select: { id: true, name: true } } },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!campaign) throw new NotFoundException('Campaña no encontrada');
    const computed = this.withComputedFields(campaign);
    if (viewer && campaign.organizerId !== viewer.userId) {
      return {
        ...computed,
        pledges: computed.pledges.filter(
          (p) => p.commerceId === viewer.commerceId
        ),
      };
    }
    return computed;
  }

  async close(id: string, organizerId: string) {
    const campaign = await this.prisma.groupBuyingCampaign.findUnique({
      where: { id },
    });
    if (!campaign) throw new NotFoundException('Campaña no encontrada');
    if (campaign.organizerId !== organizerId) {
      throw new ForbiddenException(
        'Solo el organizador puede cerrar esta campaña'
      );
    }
    if (campaign.status !== GroupBuyingCampaignStatus.OPEN) {
      throw new BadRequestException('Solo se puede cerrar una campaña abierta');
    }

    const feeConfig = await this.platformFees.resolveFeeConfig(
      FeeTransactionType.GROUP_BUYING,
      organizerId
    );

    let totalFee = 0;
    let pledges: Array<{ id: string; commerceId: string; quantity: number }> =
      [];
    let tier: PriceTier | null = null;
    await this.prisma.$transaction(async (tx) => {
      // Transición atómica: dos cierres simultáneos no cobran la comisión dos veces.
      const moved = await tx.groupBuyingCampaign.updateMany({
        where: { id, status: GroupBuyingCampaignStatus.OPEN },
        data: { status: GroupBuyingCampaignStatus.CLOSED },
      });
      if (moved.count === 0) {
        throw new BadRequestException(
          'Solo se puede cerrar una campaña abierta'
        );
      }

      // Los compromisos se leen DESPUÉS de tomar el bloqueo de la campaña:
      // los que llegaron mientras se decidía el cierre quedan incluidos (y
      // los posteriores se rechazan en pledge()).
      pledges = await tx.pledge.findMany({
        where: { campaignId: id, cancelled: false },
        select: { id: true, commerceId: true, quantity: true },
      });
      if (pledges.length === 0) {
        throw new BadRequestException(
          'No hay compromisos activos: cancela la campaña en lugar de cerrarla'
        );
      }
      const totalQuantity = pledges.reduce((sum, p) => sum + p.quantity, 0);
      tier = this.resolveTier(
        campaign.priceTiers as unknown as PriceTier[],
        totalQuantity
      );

      if (feeConfig && tier) {
        for (const pledge of pledges) {
          const baseAmount = pledge.quantity * tier.unitPrice;
          const { feeAmount } = this.platformFees.calculateFee(
            baseAmount,
            feeConfig
          );
          totalFee += feeAmount;
          await tx.pledge.update({
            where: { id: pledge.id },
            data: {
              platformFeeRate: feeConfig.rate,
              platformFeeAmount: feeAmount,
            },
          });
        }
      }
    });

    // Al cerrar quedan fijos precio y cantidades, y los comercios le pagan al
    // organizador por fuera: la comisión de toda la campaña va a su estado
    // de cuenta. Antes se calculaba por compromiso pero no se cobraba nunca.
    // Idempotente por referencia.
    if (totalFee > 0) {
      await this.platformFees.chargeProviderFee(
        FeeTransactionType.GROUP_BUYING,
        organizerId,
        Math.round(totalFee * 100) / 100,
        `FEE-GB-${id}`,
        { campaignId: id, pledges: pledges.length }
      );
    }

    const finalTier = tier as PriceTier | null;
    for (const pledge of pledges) {
      this.safeNotify(() =>
        this.notifications.notifyGroupBuyingClosed(
          pledge.commerceId,
          campaign.title,
          finalTier ? finalTier.unitPrice : null,
          pledge.quantity
        )
      );
    }

    return this.getCampaign(id, { userId: organizerId });
  }

  async cancel(id: string, organizerId: string) {
    const campaign = await this.prisma.groupBuyingCampaign.findUnique({
      where: { id },
    });
    if (!campaign) throw new NotFoundException('Campaña no encontrada');
    if (campaign.organizerId !== organizerId) {
      throw new ForbiddenException(
        'Solo el organizador puede cancelar esta campaña'
      );
    }
    if (campaign.status !== GroupBuyingCampaignStatus.OPEN) {
      throw new BadRequestException(
        'Solo se puede cancelar una campaña abierta'
      );
    }
    const moved = await this.prisma.groupBuyingCampaign.updateMany({
      where: { id, status: GroupBuyingCampaignStatus.OPEN },
      data: { status: GroupBuyingCampaignStatus.CANCELLED },
    });
    if (moved.count === 0) {
      throw new BadRequestException(
        'Solo se puede cancelar una campaña abierta'
      );
    }
    const cancelled = await this.prisma.groupBuyingCampaign.findUnique({
      where: { id },
    });
    const pledges = await this.prisma.pledge.findMany({
      where: { campaignId: id, cancelled: false },
      select: { commerceId: true },
    });
    for (const p of pledges) {
      this.safeNotify(() =>
        this.notifications.notifyGroupBuyingCancelled(
          p.commerceId,
          campaign.title
        )
      );
    }
    return cancelled;
  }

  // El organizador marca como cumplida una campaña cerrada (ya entregó o
  // coordinó la compra con los comercios).
  async fulfill(id: string, organizerId: string) {
    const campaign = await this.prisma.groupBuyingCampaign.findUnique({
      where: { id },
    });
    if (!campaign) throw new NotFoundException('Campaña no encontrada');
    if (campaign.organizerId !== organizerId) {
      throw new ForbiddenException(
        'Solo el organizador puede marcar esta campaña como cumplida'
      );
    }
    const moved = await this.prisma.groupBuyingCampaign.updateMany({
      where: { id, status: GroupBuyingCampaignStatus.CLOSED },
      data: { status: GroupBuyingCampaignStatus.FULFILLED },
    });
    if (moved.count === 0) {
      throw new BadRequestException(
        'Solo se puede marcar como cumplida una campaña cerrada'
      );
    }
    return this.prisma.groupBuyingCampaign.findUnique({ where: { id } });
  }

  // ── Moderación (administración) ─────────────────────────────────────────────

  async adminList(query: {
    status?: GroupBuyingCampaignStatus;
    search?: string;
    page: number;
    limit: number;
  }) {
    const where: Prisma.GroupBuyingCampaignWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.search) {
      where.OR = [
        { title: { contains: query.search, mode: 'insensitive' } },
        {
          organizer: {
            email: { contains: query.search, mode: 'insensitive' },
          },
        },
      ];
    }
    const [rows, total] = await Promise.all([
      this.prisma.groupBuyingCampaign.findMany({
        where,
        include: {
          organizer: {
            select: { id: true, firstName: true, lastName: true, email: true },
          },
          pledges: { select: { quantity: true, cancelled: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.groupBuyingCampaign.count({ where }),
    ]);
    return {
      data: rows.map((c) => {
        const computed = this.withComputedFields(c);
        const { pledges: _p, ...rest } = computed;
        return {
          ...rest,
          pledgesCount: computed.pledges.filter((p) => p.cancelled !== true)
            .length,
        };
      }),
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit),
    };
  }

  // Cancelación forzada por la administración (campaña abusiva, fraude…).
  async adminCancel(id: string, adminId: string, reason: string) {
    const campaign = await this.prisma.groupBuyingCampaign.findUnique({
      where: { id },
    });
    if (!campaign) throw new NotFoundException('Campaña no encontrada');
    const moved = await this.prisma.groupBuyingCampaign.updateMany({
      where: { id, status: GroupBuyingCampaignStatus.OPEN },
      data: { status: GroupBuyingCampaignStatus.CANCELLED },
    });
    if (moved.count === 0) {
      throw new BadRequestException(
        'Solo se puede cancelar una campaña abierta'
      );
    }
    await this.audit.log({
      userId: adminId,
      action: 'UPDATE',
      module: 'group-buying',
      entityId: id,
      summary: `Campaña cancelada por administración: ${campaign.title}`,
      details: { reason },
    });
    await this.notifyCancelled(id, campaign.title);
    return this.prisma.groupBuyingCampaign.findUnique({ where: { id } });
  }

  // Cancelación automática de campañas abandonadas (ver GroupBuyingScheduler).
  async cancelStale(now = new Date()) {
    const cutoff = new Date(now.getTime() - STALE_CAMPAIGN_DAYS * 86_400_000);
    const stale = await this.prisma.groupBuyingCampaign.findMany({
      where: {
        status: GroupBuyingCampaignStatus.OPEN,
        deadline: { lt: cutoff },
      },
      select: { id: true, title: true },
      take: 200,
    });
    let cancelled = 0;
    for (const c of stale) {
      const moved = await this.prisma.groupBuyingCampaign.updateMany({
        where: { id: c.id, status: GroupBuyingCampaignStatus.OPEN },
        data: { status: GroupBuyingCampaignStatus.CANCELLED },
      });
      if (moved.count === 1) {
        cancelled++;
        await this.notifyCancelled(c.id, c.title);
      }
    }
    return { cancelled };
  }

  private async notifyCancelled(campaignId: string, title: string) {
    const pledges = await this.prisma.pledge.findMany({
      where: { campaignId, cancelled: false },
      select: { commerceId: true },
    });
    for (const p of pledges) {
      this.safeNotify(() =>
        this.notifications.notifyGroupBuyingCancelled(p.commerceId, title)
      );
    }
  }

  // ── Pledges ──────────────────────────────────────────────────────────────────

  async pledge(campaignId: string, commerceId: string, dto: CreatePledgeDto) {
    const campaign = await this.prisma.groupBuyingCampaign.findUnique({
      where: { id: campaignId },
    });
    if (!campaign) throw new NotFoundException('Campaña no encontrada');
    if (campaign.status !== GroupBuyingCampaignStatus.OPEN) {
      throw new BadRequestException(
        'Esta campaña ya no acepta nuevos compromisos'
      );
    }
    if (campaign.deadline <= new Date()) {
      throw new BadRequestException('El plazo de esta campaña ya venció');
    }

    // El compromiso se escribe en una transacción que antes "toca" la campaña
    // (updateMany condicionado a OPEN y plazo vigente): toma el bloqueo de la
    // fila, así un cierre/cancelación concurrente o se ejecuta antes (y este
    // compromiso se rechaza) o después (y ya ve este compromiso). Antes un
    // compromiso podía colarse justo tras el cierre sin pagar comisión.
    const saved = await this.prisma.$transaction(async (tx) => {
      const open = await tx.groupBuyingCampaign.updateMany({
        where: {
          id: campaignId,
          status: GroupBuyingCampaignStatus.OPEN,
          deadline: { gt: new Date() },
        },
        data: { updatedAt: new Date() },
      });
      if (open.count === 0) {
        throw new BadRequestException(
          'Esta campaña ya no acepta nuevos compromisos'
        );
      }
      return tx.pledge.upsert({
        where: { campaignId_commerceId: { campaignId, commerceId } },
        create: { campaignId, commerceId, quantity: dto.quantity },
        update: { quantity: dto.quantity, cancelled: false },
      });
    });
    this.safeNotify(() =>
      this.notifications.notifyGroupBuyingPledge(
        campaign.organizerId,
        campaign.title,
        dto.quantity,
        false
      )
    );
    return saved;
  }

  async cancelPledge(campaignId: string, commerceId: string) {
    const campaign = await this.prisma.groupBuyingCampaign.findUnique({
      where: { id: campaignId },
    });
    if (!campaign) throw new NotFoundException('Campaña no encontrada');
    if (campaign.status !== GroupBuyingCampaignStatus.OPEN) {
      throw new BadRequestException(
        'Solo se puede retirar un compromiso de una campaña abierta'
      );
    }

    const pledge = await this.prisma.pledge.findUnique({
      where: { campaignId_commerceId: { campaignId, commerceId } },
    });
    if (!pledge || pledge.cancelled)
      throw new NotFoundException(
        'No tienes un compromiso activo en esta campaña'
      );

    const withdrawn = await this.prisma.pledge.update({
      where: { id: pledge.id },
      data: { cancelled: true },
    });
    this.safeNotify(() =>
      this.notifications.notifyGroupBuyingPledge(
        campaign.organizerId,
        campaign.title,
        pledge.quantity,
        true
      )
    );
    return withdrawn;
  }

  // ── Helpers ──────────────────────────────────────────────────────────────────

  // El tramo aplicable es el de mayor minQuantity que sea <= la cantidad
  // total acumulada — más volumen agregado nunca empeora el precio de nadie.
  private resolveTier(
    tiers: PriceTier[],
    totalQuantity: number
  ): PriceTier | null {
    const sorted = [...tiers].sort((a, b) => a.minQuantity - b.minQuantity);
    let applicable: PriceTier | null = null;
    for (const tier of sorted) {
      if (totalQuantity >= tier.minQuantity) applicable = tier;
    }
    return applicable;
  }

  private withComputedFields<
    T extends {
      priceTiers: unknown;
      pledges: Array<{ quantity: number; cancelled?: boolean }>;
    },
  >(campaign: T) {
    const activePledges = campaign.pledges.filter((p) => p.cancelled !== true);
    const totalQuantity = activePledges.reduce((sum, p) => sum + p.quantity, 0);
    const currentTier = this.resolveTier(
      campaign.priceTiers as unknown as PriceTier[],
      totalQuantity
    );
    const nextTier =
      (campaign.priceTiers as unknown as PriceTier[])
        .filter((t) => t.minQuantity > totalQuantity)
        .sort((a, b) => a.minQuantity - b.minQuantity)[0] ?? null;

    return {
      ...campaign,
      totalQuantity,
      currentUnitPrice: currentTier?.unitPrice ?? null,
      nextTier: nextTier
        ? { ...nextTier, unitsToUnlock: nextTier.minQuantity - totalQuantity }
        : null,
    };
  }
}
