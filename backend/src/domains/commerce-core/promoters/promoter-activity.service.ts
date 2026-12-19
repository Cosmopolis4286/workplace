import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditAction, Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  AUDIT_FACADE,
  type AuditFacade,
} from '../../identity-access/audit/audit.facade';
import { MenuService } from '../menu/menu.service';
import { StockUpdateType } from '../menu/dto/update-stock.dto';
import {
  PROMOTER_ACTION_PREFIX,
  PROMOTER_AUDIT_MODULE,
  PROMOTER_REVERTED_PREFIX,
  type PromoterActionKind,
} from './promoters.service';

export interface Snapshot {
  id: string;
  name?: string;
  price?: number | string;
  stock?: number;
  status?: string;
  categoryId?: string;
}

interface ActionDetails {
  promoterId?: string;
  commerceId?: string;
  ownerId?: string;
  kind?: PromoterActionKind;
  before?: Snapshot | null;
  after?: Snapshot | null;
}

const REVERTIBLE: PromoterActionKind[] = [
  'product_created',
  'product_updated',
  'stock_updated',
  'status_toggled',
];

// El precio llega como Decimal o número y el stock como número: se comparan
// como números. El resto (nombre, categoría, estado) son textos.
const NUMERIC: (keyof Snapshot)[] = ['price', 'stock'];
const norm = (field: keyof Snapshot, v: unknown) =>
  v === undefined || v === null ? v : NUMERIC.includes(field) ? Number(v) : v;
const differs = (field: keyof Snapshot, a: unknown, b: unknown) =>
  norm(field, a) !== norm(field, b);

/**
 * Lo que el promotor hizo en el negocio del dueño, visible para él, y la
 * posibilidad de deshacerlo. Revertir solo funciona si el producto sigue como
 * lo dejó el promotor: si hubo ventas o ediciones después, se rechaza en vez de
 * pisar cambios del propio dueño.
 */
@Injectable()
export class PromoterActivityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly menu: MenuService,
    @Inject(AUDIT_FACADE) private readonly audit: AuditFacade
  ) {}

  async list(ownerId: string, limit = 50) {
    const logs = await this.prisma.auditLog.findMany({
      where: {
        module: PROMOTER_AUDIT_MODULE,
        summary: { startsWith: PROMOTER_ACTION_PREFIX },
        details: { path: ['ownerId'], equals: ownerId },
      },
      orderBy: { createdAt: 'desc' },
      take: Math.min(100, Math.max(1, limit)),
    });
    if (logs.length === 0) return [];

    const promoterIds = [
      ...new Set(
        logs
          .map((l) => (l.details as ActionDetails | null)?.promoterId)
          .filter(Boolean)
      ),
    ] as string[];
    const [promoters, reverted] = await Promise.all([
      this.prisma.promoterProfile.findMany({
        where: { id: { in: promoterIds } },
        select: {
          id: true,
          user: { select: { firstName: true, lastName: true } },
        },
      }),
      this.prisma.auditLog.findMany({
        where: {
          module: PROMOTER_AUDIT_MODULE,
          summary: { startsWith: PROMOTER_REVERTED_PREFIX },
          details: { path: ['ownerId'], equals: ownerId },
        },
        select: { details: true },
      }),
    ]);
    const names = new Map(
      promoters.map((p) => [
        p.id,
        `${p.user.firstName} ${p.user.lastName}`.trim(),
      ])
    );
    const revertedIds = new Set(
      reverted.map(
        (r) => (r.details as { revertsId?: string } | null)?.revertsId
      )
    );

    return logs.map((l) => {
      const d = (l.details ?? {}) as ActionDetails;
      const wasReverted = revertedIds.has(l.id);
      return {
        id: l.id,
        at: l.createdAt,
        summary: l.summary.replace(PROMOTER_ACTION_PREFIX, '').trim(),
        promoterName: (d.promoterId && names.get(d.promoterId)) || 'Promotor',
        kind: d.kind ?? null,
        before: d.before ?? null,
        after: d.after ?? null,
        reverted: wasReverted,
        revertible: !wasReverted && !!d.kind && REVERTIBLE.includes(d.kind),
      };
    });
  }

  /**
   * Vista de administrador: todo lo que hacen los promotores, con filtros por
   * promotor y localidad. Incluye las reversiones del dueño.
   */
  async listForAdmin(query: {
    promoterId?: string;
    locality?: string;
    page?: number;
  }) {
    const limit = 50;
    const page = Math.max(1, query.page ?? 1);

    let promoterIds: string[] | null = query.promoterId
      ? [query.promoterId]
      : null;
    if (query.locality?.trim()) {
      const inLocality = await this.prisma.promoterProfile.findMany({
        where: {
          locality: { equals: query.locality.trim(), mode: 'insensitive' },
          ...(query.promoterId ? { id: query.promoterId } : {}),
        },
        select: { id: true },
      });
      promoterIds = inLocality.map((p) => p.id);
    }
    if (promoterIds && promoterIds.length === 0) {
      return { data: [], total: 0, page, limit };
    }

    const where: Prisma.AuditLogWhereInput = {
      module: PROMOTER_AUDIT_MODULE,
      OR: [
        { summary: { startsWith: PROMOTER_ACTION_PREFIX } },
        { summary: { startsWith: PROMOTER_REVERTED_PREFIX } },
      ],
      ...(promoterIds
        ? {
            AND: [
              {
                OR: promoterIds.map((id) => ({
                  details: { path: ['promoterId'], equals: id },
                })),
              },
            ],
          }
        : {}),
    };
    const [logs, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    const ids = (key: 'promoterId' | 'commerceId') =>
      [
        ...new Set(
          logs
            .map((l) => (l.details as Record<string, string> | null)?.[key])
            .filter(Boolean)
        ),
      ] as string[];
    const [promoters, commerces] = await Promise.all([
      this.prisma.promoterProfile.findMany({
        where: { id: { in: ids('promoterId') } },
        select: {
          id: true,
          locality: true,
          user: { select: { firstName: true, lastName: true } },
        },
      }),
      this.prisma.commerce.findMany({
        where: { id: { in: ids('commerceId') } },
        select: { id: true, name: true },
      }),
    ]);
    const promoterById = new Map(promoters.map((p) => [p.id, p]));
    const commerceName = new Map(commerces.map((c) => [c.id, c.name]));

    return {
      page,
      limit,
      total,
      data: logs.map((l) => {
        const d = (l.details ?? {}) as ActionDetails;
        const promoter = d.promoterId ? promoterById.get(d.promoterId) : null;
        const isRevert = l.summary.startsWith(PROMOTER_REVERTED_PREFIX);
        return {
          id: l.id,
          at: l.createdAt,
          type: isRevert ? 'REVERTED' : 'ACTION',
          summary: l.summary
            .replace(PROMOTER_ACTION_PREFIX, '')
            .replace(PROMOTER_REVERTED_PREFIX, '')
            .trim(),
          promoterId: d.promoterId ?? null,
          promoterName: promoter
            ? `${promoter.user.firstName} ${promoter.user.lastName}`.trim()
            : 'Promotor',
          locality: promoter?.locality ?? null,
          commerceName:
            (d.commerceId && commerceName.get(d.commerceId)) || null,
          before: d.before ?? null,
          after: d.after ?? null,
        };
      }),
    };
  }

  async revert(ownerId: string, auditId: string) {
    const log = await this.prisma.auditLog.findFirst({
      where: {
        id: auditId,
        module: PROMOTER_AUDIT_MODULE,
        summary: { startsWith: PROMOTER_ACTION_PREFIX },
        details: { path: ['ownerId'], equals: ownerId },
      },
    });
    if (!log) throw new NotFoundException('Cambio no encontrado');
    const d = (log.details ?? {}) as ActionDetails;
    if (!d.kind || !REVERTIBLE.includes(d.kind) || !d.after?.id) {
      throw new ConflictException('Este cambio no se puede deshacer');
    }
    const already = await this.prisma.auditLog.findFirst({
      where: {
        module: PROMOTER_AUDIT_MODULE,
        summary: { startsWith: PROMOTER_REVERTED_PREFIX },
        details: { path: ['revertsId'], equals: log.id },
      },
      select: { id: true },
    });
    if (already) throw new ConflictException('Este cambio ya se deshizo');

    const productId = d.after.id;
    const current = await this.prisma.product.findFirst({
      where: { id: productId, commerce: { userId: ownerId } },
      select: {
        id: true,
        name: true,
        price: true,
        stock: true,
        status: true,
        categoryId: true,
      },
    });
    if (!current) {
      throw new ConflictException('El producto ya no existe');
    }
    const changedSince = (fields: (keyof Snapshot)[]) =>
      fields.some((f) => differs(f, (current as any)[f], d.after?.[f]));
    const stale = () =>
      new ConflictException(
        'Este producto ya cambió después (por ventas o ediciones). Edítalo tú directamente'
      );

    switch (d.kind) {
      case 'product_created':
        if (changedSince(['name', 'price', 'stock', 'categoryId']))
          throw stale();
        await this.menu.deleteProduct(ownerId, productId);
        break;
      case 'product_updated': {
        const before = d.before;
        if (!before)
          throw new ConflictException('Este cambio no se puede deshacer');
        const fields = (['name', 'price', 'categoryId'] as const).filter((f) =>
          differs(f, before[f], d.after?.[f])
        );
        if (changedSince([...fields])) throw stale();
        const patch: Record<string, unknown> = {};
        for (const f of fields)
          patch[f] = f === 'price' ? Number(before[f]) : before[f];
        if (fields.length > 0)
          await this.menu.updateProduct(ownerId, productId, patch);
        break;
      }
      case 'stock_updated':
        if (changedSince(['stock']) || d.before?.stock === undefined)
          throw stale();
        await this.menu.updateStock(ownerId, productId, {
          type: StockUpdateType.SET,
          quantity: Number(d.before.stock),
        });
        break;
      case 'status_toggled':
        if (changedSince(['status'])) throw stale();
        await this.menu.toggleProductStatus(ownerId, productId);
        break;
    }

    this.audit.log({
      userId: ownerId,
      action: AuditAction.UPDATE,
      module: PROMOTER_AUDIT_MODULE,
      entityId: d.commerceId,
      summary: `${PROMOTER_REVERTED_PREFIX} ${log.summary.replace(PROMOTER_ACTION_PREFIX, '').trim()}`,
      details: {
        revertsId: log.id,
        promoterId: d.promoterId,
        commerceId: d.commerceId,
        ownerId,
        kind: d.kind,
      },
    });
    return { reverted: true };
  }
}
