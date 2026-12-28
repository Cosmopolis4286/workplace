import {
  Inject,
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { assertBusinessText } from '../../../common/utils/business-text.util';
import {
  CARACAS_TIME_ZONE,
  caracasDateTime,
  caracasDayStart,
  caracasMonthStart,
  caracasYmd,
  caracasYmdOf,
  isTodayOrFutureInCaracas,
} from '../../../common/utils/caracas-date.util';
import { PrismaService } from '../../../prisma/prisma.service';
import { ServiceStatus, ServiceEventType, Prisma, Role } from '@prisma/client';
import { features } from '../../../common/config/features';
import { CreateServiceDto } from './dto/create-service.dto';
import { UpdateServiceDto } from './dto/update-service.dto';
import { QueryServicesDto, ServiceSortBy } from './dto/query-services.dto';
import { CreateServiceCategoryDto } from './dto/create-service-category.dto';
import { CreateServiceRequestDto } from './dto/create-service-request.dto';
import { CreateServiceInquiryDto } from './dto/create-service-inquiry.dto';
import { RespondServiceInquiryDto } from './dto/respond-service-inquiry.dto';
import { CreatePriceChangeProposalDto } from './dto/create-price-change-proposal.dto';
import { NotificationsService } from '../../engagement/notifications/notifications.service';
import {
  PlatformFeesFacade,
  PLATFORM_FEES_FACADE,
} from '../../money/platform-fees/platform-fees.facade';
import {
  PlanLimitsFacade,
  PLAN_LIMITS_FACADE,
} from '../../money/plans/plan-limits.facade';
import { InsufficientEscrowFundsError } from '../../money/wallets/wallet.errors';
import { EscrowFacade, ESCROW_FACADE } from '../../money/escrow/escrow.facade';
import {
  ReputationFacade,
  REPUTATION_FACADE,
} from '../../reputation/reputation.facade';
import { CategoryScopeService } from '../../../common/category-scope/category-scope.service';
import { ServiceLeadFeeService } from './service-lead-fee.service';
import {
  normalizeTags,
  tagSearchCondition,
} from '../../../common/utils/tags.util';
import {
  accentVariants,
  searchTokens,
} from '../../../common/utils/search-tokens.util';
import { relevanceScore, smoothedRating } from './service-ranking.util';
import { fetchImageFromUrlSafely } from '../../../common/utils/safe-url-image-fetch.util';
import { writeFile, mkdir } from 'fs/promises';
import { groupDemandTerms } from './opportunity-demand.util';
import { existsSync } from 'fs';
import { join } from 'path';
import {
  add,
  div,
  gt,
  isPositive,
  sub,
  sum,
  toDecimal,
  toNumber,
  type MoneyInput,
} from '../../../common/money/money';

// Ventana de revisión desde la primera declaración de finalización.
// Si la otra parte no responde y no hay disputa, se aplica el cierre automático.
export const AUTO_CLOSE_AFTER_MS = 72 * 60 * 60 * 1000;

// Estados desde los que una parte puede declarar que el servicio terminó.
const DECLARABLE_STATUSES = [
  'CONTACTED',
  'SCHEDULED',
  'PREPARING',
  'ON_THE_WAY',
  'IN_PROGRESS',
  'PAUSED',
  'AWAITING_DELIVERY',
  'COMPLETION_PENDING',
];
// Plazo para pagar una garantía pendiente (Pago Protegido por operación).
export const GUARANTEE_PAYMENT_WINDOW_MS = 72 * 60 * 60 * 1000;

const SERVICE_SELECT = {
  id: true,
  name: true,
  description: true,
  price: true,
  priceUnit: true,
  duration: true,
  images: true,
  status: true,
  hasEscrow: true,
  tags: true,
  modalities: true,
  itemFields: true,
  createdAt: true,
  // El formulario de edición precarga la categoría desde aquí.
  categoryId: true,
  category: { select: { id: true, name: true, color: true, icon: true } },
  user: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      username: true,
      avatar: true,
      country: true,
      state: true,
      city: true,
      category: { select: { name: true } },
      subcategory: { select: { name: true } },
    },
  },
};

// Toda la conversación entre cliente y proveedor se hace por el chat de la
// solicitud: el proveedor nunca recibe el teléfono ni el correo del cliente.
// La dirección del servicio solo se muestra cuando el proveedor ya aceptó
// (CONTACTED en adelante), porque la necesita para hacer el trabajo.
// Antes recibía todo desde que entraba la solicitud y podía cerrar el trato
// por fuera (rechazándola en la app) sin que la plataforma participara.
const ADDRESS_HIDDEN_STATUSES = ['PENDING', 'SEEN', 'REJECTED', 'CANCELLED'];

export function withClientContactForViewer<
  T extends {
    providerId: string;
    status: string;
    clientPhone: string | null;
    clientEmail: string | null;
    address: string | null;
  },
>(req: T, viewerId: string | null): T & { contactHidden: boolean } {
  if (viewerId !== req.providerId) return { ...req, contactHidden: false };
  return {
    ...req,
    clientPhone: null,
    clientEmail: null,
    address: ADDRESS_HIDDEN_STATUSES.includes(req.status) ? null : req.address,
    contactHidden: true,
  };
}

@Injectable()
export class ServicesService {
  private readonly logger = new Logger(ServicesService.name);

  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
    @Inject(PLATFORM_FEES_FACADE) private platformFees: PlatformFeesFacade,
    @Inject(PLAN_LIMITS_FACADE) private planLimits: PlanLimitsFacade,
    @Inject(ESCROW_FACADE) private escrow: EscrowFacade,
    @Inject(REPUTATION_FACADE) private reputation: ReputationFacade,
    private readonly categoryScope: CategoryScopeService,
    private readonly leadFees: ServiceLeadFeeService
  ) {}

  // ─── Catalog (public) ─────────────────────────────────────────────────────

  // `forCreation`: dos casos de uso distintos comparten este endpoint.
  // - false (default, catálogo de búsqueda pública): solo categorías con al
  //   menos un servicio ACTIVE — no tiene sentido ofrecer un filtro vacío.
  // - true (selector del formulario "Nuevo Servicio"): sin ese filtro, para
  //   no atraparse en un cold-start (una categoría recién habilitada para un
  //   rubro nunca aparecería hasta que alguien publicara el primer servicio
  //   ahí) — en su lugar se filtra por CategoryScopeService al rubro del
  //   usuario, que es la restricción que sí aplica al publicar.
  async getCatalogCategories(
    user?: { id: string; role: Role },
    forCreation = false
  ) {
    const userCategoryId =
      forCreation &&
      user &&
      user.role !== Role.SUPERADMIN &&
      user.role !== Role.ADMIN
        ? await this.categoryScope.getUserCategoryId(user.id)
        : null;

    const cats = await this.prisma.serviceCategory.findMany({
      where: forCreation
        ? undefined
        : { services: { some: { status: ServiceStatus.ACTIVE } } },
      select: {
        id: true,
        name: true,
        color: true,
        icon: true,
        userCategoryIds: true,
        _count: {
          select: { services: { where: { status: ServiceStatus.ACTIVE } } },
        },
      },
      orderBy: { name: 'asc' },
    });

    const scoped =
      forCreation &&
      user &&
      user.role !== Role.SUPERADMIN &&
      user.role !== Role.ADMIN
        ? this.categoryScope.filterByCategory(cats, userCategoryId)
        : cats;

    return {
      data: scoped.map((c) => ({
        id: c.id,
        name: c.name,
        color: c.color,
        icon: c.icon,
        serviceCount: c._count.services,
      })),
    };
  }

  // Top tags reales (por frecuencia) entre servicios activos, opcionalmente
  // filtrados por substring `q` para autocompletado. Se trae solo la columna
  // `tags` y se cuenta en memoria: evita mantener una tabla maestra aparte.
  async getPopularTags(
    q?: string,
    limit = 20
  ): Promise<{ tag: string; count: number }[]> {
    const services = await this.prisma.service.findMany({
      where: { status: ServiceStatus.ACTIVE },
      select: { tags: true },
    });
    const counts = new Map<string, number>();
    for (const s of services) {
      for (const tag of s.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
    const query = q?.trim().toLowerCase();
    return Array.from(counts.entries())
      .filter(([tag]) => !query || tag.includes(query))
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([tag, count]) => ({ tag, count }));
  }

  async getCatalogProviders(page = 1, limit = 24) {
    limit = Math.min(48, Math.max(1, limit));
    const skip = (page - 1) * limit;
    // Una cuenta suspendida o dada de baja no aparece en el catálogo.
    const where = {
      isActive: true,
      services: { some: { status: ServiceStatus.ACTIVE } },
    };
    const [users, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip,
        take: limit,
        select: {
          id: true,
          firstName: true,
          lastName: true,
          username: true,
          avatar: true,
          category: { select: { name: true } },
          subcategory: { select: { name: true } },
          _count: {
            select: { services: { where: { status: ServiceStatus.ACTIVE } } },
          },
        },
      }),
      this.prisma.user.count({ where }),
    ]);
    return {
      data: users.map((u) => ({
        id: u.id,
        name: `${u.firstName} ${u.lastName}`.trim(),
        username: u.username,
        avatar: u.avatar,
        category: u.category?.name ?? null,
        subcategory: u.subcategory?.name ?? null,
        serviceCount: u._count.services,
      })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  // Calificación (solo reseñas visibles) y trabajos completados de cada
  // prestador, en dos consultas agregadas. Antes cada tarjeta cargaba TODAS las
  // reseñas del prestador —incluidas las ocultas por moderación— para promediarlas.
  private async providerStats(userIds: string[]) {
    const ids = [...new Set(userIds)];
    const stats = new Map<
      string,
      { avg: number | null; count: number; completed: number }
    >();
    if (ids.length === 0) return stats;
    const [reviews, closed] = await Promise.all([
      this.prisma.review.groupBy({
        by: ['targetId'],
        where: { targetId: { in: ids }, isHidden: false },
        _avg: { rating: true },
        _count: { _all: true },
      }),
      this.prisma.serviceRequest.groupBy({
        by: ['providerId'],
        where: { providerId: { in: ids }, status: 'CLOSED' },
        _count: { _all: true },
      }),
    ]);
    for (const id of ids) stats.set(id, { avg: null, count: 0, completed: 0 });
    for (const r of reviews) {
      const s = stats.get(r.targetId)!;
      s.avg = r._avg.rating ? Number(r._avg.rating.toFixed(2)) : null;
      s.count = r._count._all;
    }
    for (const c of closed) stats.get(c.providerId)!.completed = c._count._all;
    return stats;
  }

  private attachStats<T extends { user: { id: string } & Record<string, any> }>(
    items: T[],
    stats: Awaited<ReturnType<ServicesService['providerStats']>>
  ) {
    return items.map((item) => {
      const s = stats.get(item.user.id);
      return {
        ...item,
        user: {
          ...item.user,
          rating: s?.avg ?? null,
          reviewsCount: s?.count ?? 0,
          completedCount: s?.completed ?? 0,
        },
      };
    });
  }

  // Cada palabra debe aparecer en algún campo, en cualquier orden y sin
  // importar los acentos ("diseno" encuentra "Diseño").
  private catalogSearchConditions(search?: string): Prisma.ServiceWhereInput[] {
    return (search ? searchTokens(search) : []).map((token) => {
      const fields: Prisma.ServiceWhereInput[] = [];
      for (const v of accentVariants(token)) {
        const contains = { contains: v, mode: 'insensitive' as const };
        fields.push(
          { name: contains },
          { description: contains },
          { category: { name: contains } }
        );
      }
      fields.push({ tags: tagSearchCondition(token) });
      return { OR: fields };
    });
  }

  async getCatalogServices(dto: QueryServicesDto) {
    const page = Math.max(1, parseInt(dto.page ?? '1'));
    const limit = Math.min(48, Math.max(1, parseInt(dto.limit ?? '16')));

    // Solo servicios de cuentas activas: al suspender una cuenta, sus
    // servicios dejan de verse y de recibir solicitudes (y vuelven al reactivar).
    const and: Prisma.ServiceWhereInput[] = this.catalogSearchConditions(
      dto.search
    );
    const where: Prisma.ServiceWhereInput = {
      status: ServiceStatus.ACTIVE,
      user: { isActive: true },
    };
    if (dto.categoryId) where.categoryId = dto.categoryId;
    if (dto.userId) where.userId = dto.userId;
    const price: Prisma.DecimalFilter = {};
    if (dto.priceMin) price.gte = parseFloat(dto.priceMin);
    if (dto.priceMax) price.lte = parseFloat(dto.priceMax);
    if (price.gte !== undefined || price.lte !== undefined) where.price = price;
    if (dto.modality) {
      // "Cualquiera" o sin modalidades declaradas cubre a todas.
      and.push({
        OR: [
          { modalities: { hasSome: [dto.modality, 'ANY'] } },
          { modalities: { isEmpty: true } },
        ],
      });
    }
    if (dto.minRating) {
      const min = parseFloat(dto.minRating);
      const good = await this.prisma.review.groupBy({
        by: ['targetId'],
        where: { isHidden: false },
        having: { rating: { _avg: { gte: min } } },
      });
      and.push({ userId: { in: good.map((g) => g.targetId) } });
    }
    if (and.length) where.AND = and;

    const sort = dto.sort ?? ServiceSortBy.RELEVANCE;
    const location =
      dto.parish || dto.city || dto.municipality || dto.state || dto.country;
    if (location) {
      return this.getCatalogServicesNearMe(where, dto, page, limit, sort);
    }
    const res = await this.queryCatalogPage(where, sort, page, limit);
    return { ...res, page, limit, totalPages: Math.ceil(res.total / limit) };
  }

  private static readonly RANK_CANDIDATES = 500;

  // Una página del catálogo. «Relevancia» y «Mejor calificados» se ordenan por
  // un puntaje que combina reseñas y trabajos hechos (ver service-ranking.util):
  // no se puede expresar en un ORDER BY, así que se puntúan los candidatos más
  // recientes y se pagina en memoria.
  private async queryCatalogPage(
    where: Prisma.ServiceWhereInput,
    sort: ServiceSortBy,
    page: number,
    limit: number
  ) {
    const skip = (page - 1) * limit;
    if (sort === ServiceSortBy.RELEVANCE || sort === ServiceSortBy.RATING) {
      const [candidates, total] = await Promise.all([
        this.prisma.service.findMany({
          where,
          select: { id: true, userId: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
          take: ServicesService.RANK_CANDIDATES,
        }),
        this.prisma.service.count({ where }),
      ]);
      const stats = await this.providerStats(candidates.map((c) => c.userId));
      const scored = candidates.map((c) => {
        const st = stats.get(c.userId)!;
        const score =
          sort === ServiceSortBy.RATING
            ? smoothedRating(st.avg, st.count) + st.completed / 1000
            : relevanceScore({
                ratingAvg: st.avg,
                ratingCount: st.count,
                completed: st.completed,
                createdAt: c.createdAt,
              });
        return { id: c.id, score };
      });
      scored.sort((a, b) => b.score - a.score);
      const ids = scored.slice(skip, skip + limit).map((x) => x.id);
      const rows = await this.prisma.service.findMany({
        where: { id: { in: ids } },
        select: SERVICE_SELECT,
      });
      const byId = new Map(rows.map((r) => [r.id, r]));
      const ordered = ids.map((id) => byId.get(id)!).filter(Boolean);
      return { data: this.attachStats(ordered, stats), total };
    }

    let orderBy: Prisma.ServiceOrderByWithRelationInput = { createdAt: 'desc' };
    if (sort === ServiceSortBy.PRICE_ASC) orderBy = { price: 'asc' };
    else if (sort === ServiceSortBy.PRICE_DESC) orderBy = { price: 'desc' };
    else if (sort === ServiceSortBy.NAME) orderBy = { name: 'asc' };
    const [data, total] = await Promise.all([
      this.prisma.service.findMany({
        where,
        select: SERVICE_SELECT,
        skip,
        take: limit,
        orderBy,
      }),
      this.prisma.service.count({ where }),
    ]);
    const stats = await this.providerStats(data.map((d) => d.user.id));
    return { data: this.attachStats(data, stats), total };
  }

  /**
   * Filtra servicios por ubicación del proveedor con fallback en cascada:
   * parroquia → ciudad → municipio → estado → país (solo los niveles pedidos).
   * Los servicios remotos se ofrecen siempre: no dependen de dónde esté el
   * prestador (antes desaparecían al filtrar por zona).
   */
  private async getCatalogServicesNearMe(
    baseWhere: Prisma.ServiceWhereInput,
    dto: QueryServicesDto,
    page: number,
    limit: number,
    sort: ServiceSortBy
  ) {
    const tiers: {
      tier: 'parish' | 'city' | 'municipality' | 'state' | 'country';
      user: Prisma.UserWhereInput;
    }[] = [];
    const eq = (v: string) => ({ equals: v, mode: 'insensitive' as const });
    if (dto.parish)
      tiers.push({ tier: 'parish', user: { parish: eq(dto.parish) } });
    if (dto.city) tiers.push({ tier: 'city', user: { city: eq(dto.city) } });
    if (dto.municipality)
      tiers.push({
        tier: 'municipality',
        user: { municipality: eq(dto.municipality) },
      });
    if (dto.state)
      tiers.push({ tier: 'state', user: { state: eq(dto.state) } });
    if (dto.country)
      tiers.push({ tier: 'country', user: { country: eq(dto.country) } });

    const remote: Prisma.ServiceWhereInput = {
      modalities: { has: 'REMOTE' },
    };
    const withAnd = (
      extra: Prisma.ServiceWhereInput
    ): Prisma.ServiceWhereInput => ({
      ...baseWhere,
      AND: [...((baseWhere.AND as Prisma.ServiceWhereInput[]) ?? []), extra],
    });

    // El nivel lo decide quién atiende en persona en esa zona; los remotos se
    // suman a ese nivel sin impedir que se amplíe la zona.
    for (const { tier, user } of tiers) {
      const local = await this.prisma.service.count({
        where: {
          ...baseWhere,
          user: { ...(baseWhere.user as object), ...user },
        },
      });
      if (local === 0) continue;
      const where = withAnd({
        OR: [{ user: { ...user } }, remote],
      });
      const res = await this.queryCatalogPage(where, sort, page, limit);
      return {
        ...res,
        page,
        limit,
        totalPages: Math.ceil(res.total / limit),
        locationTier: tier,
      };
    }

    const res = await this.queryCatalogPage(withAnd(remote), sort, page, limit);
    return {
      ...res,
      page,
      limit,
      totalPages: Math.ceil(res.total / limit),
      locationTier: null,
    };
  }

  async getCatalogServiceById(id: string) {
    const s = await this.prisma.service.findFirst({
      where: { id, status: ServiceStatus.ACTIVE, user: { isActive: true } },
      select: SERVICE_SELECT,
    });
    if (!s) throw new NotFoundException('Servicio no encontrado');
    const stats = await this.providerStats([s.user.id]);
    return this.attachStats([s], stats)[0];
  }

  // ─── My Services (authenticated) ─────────────────────────────────────────

  async getMyServices(userId: string, dto: QueryServicesDto) {
    const page = Math.max(1, parseInt(dto.page ?? '1'));
    const limit = Math.min(48, Math.max(1, parseInt(dto.limit ?? '16')));
    const skip = (page - 1) * limit;

    const where: Prisma.ServiceWhereInput = { userId };
    if (dto.search) {
      where.OR = [
        { name: { contains: dto.search, mode: 'insensitive' } },
        { description: { contains: dto.search, mode: 'insensitive' } },
      ];
    }
    if (dto.status) where.status = dto.status;

    const [data, total] = await Promise.all([
      this.prisma.service.findMany({
        where,
        select: SERVICE_SELECT,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.service.count({ where }),
    ]);
    // Solicitudes por servicio (total y en curso) para mostrarlas en la tarjeta
    // y avisar antes de pausar o archivar algo con trabajo abierto.
    const ids = data.map((d) => d.id);
    const grouped = ids.length
      ? await this.prisma.serviceRequest.groupBy({
          by: ['serviceId', 'status'],
          where: { serviceId: { in: ids } },
          _count: { _all: true },
        })
      : [];
    const open = new Set<string>(ServicesService.OPEN_REQUEST_STATUSES);
    const counts = new Map<string, { total: number; open: number }>();
    for (const g of grouped) {
      const c = counts.get(g.serviceId) ?? { total: 0, open: 0 };
      c.total += g._count._all;
      if (open.has(g.status)) c.open += g._count._all;
      counts.set(g.serviceId, c);
    }
    return {
      data: data.map((d) => ({
        ...d,
        requestCount: counts.get(d.id)?.total ?? 0,
        openRequestCount: counts.get(d.id)?.open ?? 0,
      })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getMyServicesStats(userId: string) {
    const grouped = await this.prisma.service.groupBy({
      by: ['status'],
      where: { userId },
      _count: { _all: true },
    });
    const counts: Record<string, number> = {
      ACTIVE: 0,
      PAUSED: 0,
      INACTIVE: 0,
    };
    for (const g of grouped) counts[g.status] = g._count._all;
    const total = counts.ACTIVE + counts.PAUSED + counts.INACTIVE;
    return {
      total,
      activos: counts.ACTIVE,
      pausados: counts.PAUSED,
      inactivos: counts.INACTIVE,
    };
  }

  // Modalidades: solo valores del catálogo activo (ServiceModality, gestionado
  // por admin). 'ANY' ("cualquiera") ya cubre a las demás, así que combinarlo
  // con otras es contradictorio y se normaliza a solo 'ANY'.
  private async normalizeModalities(
    modalities: string[] | undefined
  ): Promise<string[] | undefined> {
    if (!modalities) return undefined;
    const unique = [...new Set(modalities)];
    if (unique.length === 0) return unique;
    const active = await this.prisma.serviceModality.findMany({
      where: { isActive: true },
      select: { value: true },
    });
    const allowed = new Set(active.map((m) => m.value));
    const invalid = unique.filter((m) => !allowed.has(m));
    if (invalid.length > 0) {
      throw new BadRequestException(
        `Modalidad no disponible: ${invalid.join(', ')}`
      );
    }
    return unique.includes('ANY') ? ['ANY'] : unique;
  }

  // Sin categoría el servicio no aparece en los filtros del catálogo. Se exige
  // solo si el rubro del usuario tiene categorías disponibles: con un rubro
  // sin catálogo todavía (cold-start) no hay nada que elegir.
  private async assertCategoryChosen(
    userId: string,
    categoryId: string | undefined
  ) {
    if (categoryId) return;
    const [userCategoryId, cats] = await Promise.all([
      this.categoryScope.getUserCategoryId(userId),
      this.prisma.serviceCategory.findMany({
        select: { userCategoryIds: true },
      }),
    ]);
    if (this.categoryScope.filterByCategory(cats, userCategoryId).length > 0) {
      throw new BadRequestException(
        'Elige una categoría para que los clientes encuentren tu servicio'
      );
    }
  }

  async createService(userId: string, dto: CreateServiceDto) {
    assertBusinessText(dto.name, dto.description);
    await this.assertCategoryChosen(userId, dto.categoryId);
    const modalities = await this.normalizeModalities(dto.modalities);
    if (
      dto.status !== ServiceStatus.PAUSED &&
      dto.status !== ServiceStatus.INACTIVE
    ) {
      await this.planLimits.assertServiceLimit(userId);
    }
    return this.prisma.service.create({
      data: {
        ...dto,
        tags: normalizeTags(dto.tags) ?? [],
        ...(modalities && { modalities }),
        userId,
      },
      select: SERVICE_SELECT,
    });
  }

  async updateService(id: string, userId: string, dto: UpdateServiceDto) {
    assertBusinessText(dto.name, dto.description);
    const current = await this.assertOwner(id, userId);
    const modalities = await this.normalizeModalities(dto.modalities);
    // Reactivar por edición también consume cupo del plan (igual que toggle).
    if (
      dto.status === ServiceStatus.ACTIVE &&
      current.status !== ServiceStatus.ACTIVE
    ) {
      await this.planLimits.assertServiceLimit(userId);
    }
    return this.prisma.service.update({
      where: { id },
      data: {
        ...dto,
        tags: normalizeTags(dto.tags),
        ...(modalities && { modalities }),
      },
      select: SERVICE_SELECT,
    });
  }

  // Borrar un servicio borra en cascada sus solicitudes (historial, mensajes,
  // reseñas y hasta garantías retenidas), así que solo se permite si nunca
  // tuvo solicitudes. Con historial se archiva (INACTIVE): deja de verse en el
  // catálogo pero conserva todo.
  async deleteService(id: string, userId: string) {
    await this.assertOwner(id, userId);
    const [open, total] = await Promise.all([
      this.prisma.serviceRequest.count({
        where: {
          serviceId: id,
          status: { in: ServicesService.OPEN_REQUEST_STATUSES as any },
        },
      }),
      this.prisma.serviceRequest.count({ where: { serviceId: id } }),
    ]);
    if (open > 0) {
      throw new ConflictException(
        `No puedes eliminar este servicio: tiene ${open} solicitud${open === 1 ? '' : 'es'} en curso. Termínala${open === 1 ? '' : 's'} o pausa el servicio.`
      );
    }
    if (total > 0) {
      throw new ConflictException(
        'Este servicio tiene historial de solicitudes y reseñas que se perderían. Archívalo (Inactivo) en vez de eliminarlo.'
      );
    }
    await this.prisma.service.delete({ where: { id } });
  }

  async toggleStatus(id: string, userId: string) {
    const s = await this.assertOwner(id, userId);
    const next =
      s.status === ServiceStatus.ACTIVE
        ? ServiceStatus.PAUSED
        : ServiceStatus.ACTIVE;
    if (next === ServiceStatus.ACTIVE) {
      await this.planLimits.assertServiceLimit(userId);
    }
    return this.prisma.service.update({
      where: { id },
      data: { status: next },
      select: SERVICE_SELECT,
    });
  }

  // ─── Imágenes ───────────────────────────────────────────────────────────────
  // slot 0 = principal, 1-2 = secundarias. `images` es un array de largo fijo
  // 3 rellenado con '' en los huecos para que un slot se pueda reemplazar sin
  // afectar a los demás.

  private async setServiceImageSlot(
    id: string,
    slot: number,
    relativePath: string
  ) {
    const s = await this.prisma.service.findUnique({
      where: { id },
      select: { images: true },
    });
    const current = [...(s?.images ?? [])];
    while (current.length < 3) current.push('');
    current[slot] = relativePath;
    // Recorta huecos finales vacíos para no persistir slots vacíos de más.
    while (current.length > 0 && current[current.length - 1] === '')
      current.pop();
    return this.prisma.service.update({
      where: { id },
      data: { images: current },
      select: SERVICE_SELECT,
    });
  }

  async setServiceImageFromUpload(
    id: string,
    userId: string,
    slot: number,
    file: Express.Multer.File
  ) {
    await this.assertOwner(id, userId);
    return this.setServiceImageSlot(
      id,
      slot,
      `/uploads/services/${file.filename}`
    );
  }

  async importServiceImageFromUrl(
    id: string,
    userId: string,
    slot: number,
    url: string
  ) {
    await this.assertOwner(id, userId);
    const { buffer, extension } = await fetchImageFromUrlSafely(url);

    const uploadPath = join(process.cwd(), 'uploads', 'services');
    if (!existsSync(uploadPath)) await mkdir(uploadPath, { recursive: true });

    const filename = `${Date.now()}-${Math.round(Math.random() * 1e9)}${extension}`;
    await writeFile(join(uploadPath, filename), buffer);

    return this.setServiceImageSlot(id, slot, `/uploads/services/${filename}`);
  }

  // ─── Moderación (admin) ─────────────────────────────────────────────────────
  // A diferencia de toggleStatus (dueño, alterna ACTIVE↔PAUSED), esto lo usa
  // un admin para ocultar un servicio ajeno del catálogo — nunca deja el
  // servicio ACTIVE, y el dueño no puede reactivarlo con su propio toggle
  // (que solo alterna entre ACTIVE/PAUSED, nunca toca/sale de INACTIVE).

  async moderateService(id: string, hide: boolean) {
    const s = await this.prisma.service.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!s) throw new NotFoundException('Servicio no encontrado');

    return this.prisma.service.update({
      where: { id },
      data: { status: hide ? ServiceStatus.INACTIVE : ServiceStatus.PAUSED },
      select: SERVICE_SELECT,
    });
  }

  // ─── Categories (admin) ───────────────────────────────────────────────────

  async getCategories() {
    return this.prisma.serviceCategory.findMany({ orderBy: { name: 'asc' } });
  }

  async createCategory(dto: CreateServiceCategoryDto) {
    return this.prisma.serviceCategory.create({ data: dto });
  }

  async updateCategory(id: string, dto: Partial<CreateServiceCategoryDto>) {
    return this.prisma.serviceCategory.update({ where: { id }, data: dto });
  }

  async deleteCategory(id: string) {
    await this.prisma.serviceCategory.delete({ where: { id } });
  }

  // ─── Modalities (admin) ───────────────────────────────────────────────────

  async getModalities() {
    return this.prisma.serviceModality.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
    });
  }

  async getAllModalities() {
    return this.prisma.serviceModality.findMany({
      orderBy: { sortOrder: 'asc' },
    });
  }

  async createModality(dto: {
    name: string;
    value: string;
    emoji?: string;
    sortOrder?: number;
  }) {
    return this.prisma.serviceModality.create({
      data: {
        name: dto.name,
        value: dto.value,
        emoji: dto.emoji,
        sortOrder: dto.sortOrder ?? 0,
      },
    });
  }

  async updateModality(
    id: string,
    dto: Partial<{
      name: string;
      value: string;
      emoji: string;
      sortOrder: number;
      isActive: boolean;
    }>
  ) {
    return this.prisma.serviceModality.update({
      where: { id },
      data: dto,
    });
  }

  async deleteModality(id: string) {
    await this.prisma.serviceModality.delete({ where: { id } });
  }

  // ─── Service Requests ─────────────────────────────────────────────────────

  // Estados que cuentan como "trato abierto": el proveedor todavía no resolvió la solicitud.
  // Todo lo que no es terminal: antes solo contaba PENDING/SEEN/CONTACTED, y en
  // cuanto el proveedor pasaba el trabajo a "en curso" el cliente podía abrir
  // solicitudes duplicadas y las estadísticas de activas lo subcontaban.
  private static readonly OPEN_REQUEST_STATUSES = [
    'PENDING',
    'SEEN',
    'CONTACTED',
    'SCHEDULED',
    'PREPARING',
    'ON_THE_WAY',
    'IN_PROGRESS',
    'PAUSED',
    'AWAITING_DELIVERY',
    'COMPLETION_PENDING',
  ];

  // Consulta preliminar: no exige KYC, no crea ServiceRequest y no toca
  // límites de contratación, comisiones, créditos ni escrow.
  async createServiceInquiry(
    dto: CreateServiceInquiryDto,
    requesterId: string
  ) {
    const service = await this.prisma.service.findUnique({
      where: { id: dto.serviceId },
      select: {
        id: true,
        userId: true,
        status: true,
        modalities: true,
        user: { select: { isActive: true } },
      },
    });
    if (
      !service ||
      service.status !== ServiceStatus.ACTIVE ||
      !service.user.isActive
    ) {
      throw new NotFoundException(
        'El servicio no existe o ya no está disponible'
      );
    }
    if (service.userId === requesterId) {
      throw new BadRequestException('No puedes consultar tu propio servicio');
    }
    if (
      dto.modality &&
      service.modalities.length > 0 &&
      !service.modalities.includes(dto.modality)
    ) {
      throw new BadRequestException(
        'La modalidad seleccionada no está disponible para este servicio'
      );
    }

    const existing = await this.prisma.serviceInquiry.findFirst({
      where: {
        serviceId: service.id,
        requesterId,
        status: 'OPEN',
      },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException(
        'Ya tienes una consulta abierta para este servicio'
      );
    }

    const windowStart = new Date(Date.now() - 10 * 60 * 1000);
    const recentCount = await this.prisma.serviceInquiry.count({
      where: { requesterId, createdAt: { gte: windowStart } },
    });
    if (recentCount >= 5) {
      throw new BadRequestException(
        'Has enviado demasiadas consultas en poco tiempo. Intenta más tarde.'
      );
    }

    try {
      const inquiry = await this.prisma.serviceInquiry.create({
        data: {
          serviceId: service.id,
          providerId: service.userId,
          requesterId,
          modality: dto.modality ?? 'ANY',
          preferredDate: dto.preferredDate
            ? caracasDateTime(dto.preferredDate)
            : undefined,
          preferredTime: dto.preferredTime,
          address: dto.address,
          city: dto.city,
          clientPhone: dto.clientPhone,
          message: dto.message,
        },
        include: {
          service: {
            select: { id: true, name: true, price: true, priceUnit: true },
          },
        },
      });
      try {
        await this.notifications.notifyNewServiceInquiry(
          service.userId,
          inquiry.service.name,
          inquiry.id
        );
      } catch (error) {
        this.logger.warn(
          `No se pudo notificar la nueva consulta ${inquiry.id}: ${String(error)}`
        );
      }
      return inquiry;
    } catch (error) {
      // El índice único parcial es la garantía final ante dos altas simultáneas.
      if (
        error &&
        typeof error === 'object' &&
        'code' in error &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Ya tienes una consulta abierta para este servicio'
        );
      }
      throw error;
    }
  }

  async respondToServiceInquiry(
    inquiryId: string,
    providerId: string,
    dto: RespondServiceInquiryDto
  ) {
    const inquiry = await this.prisma.serviceInquiry.findUnique({
      where: { id: inquiryId },
      select: { id: true, providerId: true, status: true },
    });
    if (!inquiry) throw new NotFoundException('Consulta no encontrada');
    if (inquiry.providerId !== providerId) {
      throw new ForbiddenException('No puedes responder esta consulta');
    }
    if (inquiry.status !== 'OPEN') {
      throw new ConflictException('La consulta ya fue respondida o cerrada');
    }

    const updated = await this.prisma.serviceInquiry.updateMany({
      where: { id: inquiryId, providerId, status: 'OPEN' },
      data: { providerResponse: dto.response.trim(), status: 'RESPONDED' },
    });
    if (updated.count !== 1) {
      throw new ConflictException(
        'La consulta cambió; actualiza e intenta de nuevo'
      );
    }
    const updatedInquiry = await this.prisma.serviceInquiry.findUnique({
      where: { id: inquiryId },
      include: {
        service: {
          select: { id: true, name: true, price: true, priceUnit: true },
        },
      },
    });
    if (!updatedInquiry) {
      throw new NotFoundException('Consulta no encontrada');
    }

    try {
      await this.notifications.notifyServiceInquiryResponded(
        updatedInquiry.requesterId,
        updatedInquiry.service.name,
        updatedInquiry.id
      );
    } catch (error) {
      this.logger.warn(
        `No se pudo notificar la respuesta de consulta ${inquiryId}: ${String(error)}`
      );
    }

    // Esta respuesta nunca expone teléfono ni dirección exacta.
    return {
      ...updatedInquiry,
      clientPhone: null,
      address: null,
      contactHidden: true,
    };
  }

  async updateServiceInquiryStatus(
    inquiryId: string,
    actorId: string,
    action: 'CANCEL' | 'CLOSE',
    reason?: string
  ) {
    const inquiry = await this.prisma.serviceInquiry.findUnique({
      where: { id: inquiryId },
      select: {
        id: true,
        requesterId: true,
        providerId: true,
        status: true,
        service: { select: { name: true } },
      },
    });
    if (!inquiry) throw new NotFoundException('Consulta no encontrada');

    const isRequester = inquiry.requesterId === actorId;
    const isProvider = inquiry.providerId === actorId;
    if (!isRequester && !isProvider) {
      throw new ForbiddenException('No puedes modificar esta consulta');
    }
    if (action === 'CANCEL' && !isRequester) {
      throw new ForbiddenException(
        'Solo quien envió la consulta puede cancelarla'
      );
    }

    const targetStatus = action === 'CANCEL' ? 'CANCELLED' : 'CLOSED';
    if (inquiry.status === targetStatus) {
      return { id: inquiry.id, status: targetStatus, alreadyApplied: true };
    }
    if (inquiry.status !== 'OPEN' && inquiry.status !== 'RESPONDED') {
      throw new ConflictException('La consulta ya no admite cambios');
    }

    const updated = await this.prisma.serviceInquiry.updateMany({
      where: {
        id: inquiryId,
        status: { in: ['OPEN', 'RESPONDED'] },
        ...(action === 'CANCEL' ? { requesterId: actorId } : {}),
        ...(action === 'CLOSE'
          ? { OR: [{ requesterId: actorId }, { providerId: actorId }] }
          : {}),
      },
      data: {
        status: targetStatus,
        ...(reason?.trim() ? { closeReason: reason.trim() } : {}),
      },
    });

    if (updated.count !== 1) {
      const current = await this.prisma.serviceInquiry.findUnique({
        where: { id: inquiryId },
        select: { status: true },
      });
      if (current?.status === targetStatus) {
        return { id: inquiry.id, status: targetStatus, alreadyApplied: true };
      }
      throw new ConflictException(
        'La consulta cambió; actualiza e intenta de nuevo'
      );
    }

    const recipientId =
      actorId === inquiry.requesterId
        ? inquiry.providerId
        : inquiry.requesterId;
    try {
      await this.notifications.notifyServiceInquiryClosed(
        recipientId,
        inquiry.service.name,
        inquiry.id,
        targetStatus,
        reason
      );
    } catch (error) {
      this.logger.warn(
        `No se pudo notificar el cierre de consulta ${inquiryId}: ${String(error)}`
      );
    }
    return { id: inquiry.id, status: targetStatus, alreadyApplied: false };
  }

  async getMyServiceInquiries(
    userId: string,
    asRole: 'provider' | 'client' = 'client',
    page = 1,
    limit = 20
  ) {
    if (asRole !== 'provider' && asRole !== 'client') {
      throw new BadRequestException('El ámbito debe ser provider o client');
    }
    if (!Number.isSafeInteger(page) || page < 1) {
      throw new BadRequestException(
        'La página debe ser un entero mayor que cero'
      );
    }
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
      throw new BadRequestException(
        'El límite debe ser un entero entre 1 y 100'
      );
    }
    const where: Prisma.ServiceInquiryWhereInput =
      asRole === 'provider' ? { providerId: userId } : { requesterId: userId };
    const [data, total] = await Promise.all([
      this.prisma.serviceInquiry.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          service: {
            select: { id: true, name: true, price: true, priceUnit: true },
          },
        },
      }),
      this.prisma.serviceInquiry.count({ where }),
    ]);

    return {
      data: data.map((inquiry) =>
        asRole === 'provider'
          ? {
              ...inquiry,
              clientPhone: null,
              address: null,
              contactHidden: true,
            }
          : { ...inquiry, contactHidden: false }
      ),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Convierte una consulta en una contratación formal por acción explícita del
   * cliente. La consulta y la solicitud quedan vinculadas de forma 1:1.
   * La transición y la creación ocurren en una transacción; no inicia pagos
   * ni escrow. Repetir la petición devuelve la solicitud ya creada.
   */
  async convertServiceInquiryToRequest(
    inquiryId: string,
    requesterId: string,
    dto: {
      preferredDate?: string;
      clientPhone?: string;
      description?: string;
    }
  ) {
    const existing = await this.prisma.serviceRequest.findUnique({
      where: { inquiryId },
    });
    if (existing) {
      if (existing.requesterId !== requesterId) {
        throw new ForbiddenException('No puedes acceder a esta contratación');
      }
      return { ...existing, alreadyApplied: true };
    }

    const inquirySnapshot = await this.prisma.serviceInquiry.findUnique({
      where: { id: inquiryId },
      select: { providerId: true, requesterId: true },
    });
    if (!inquirySnapshot) {
      throw new NotFoundException('Consulta no encontrada');
    }
    if (inquirySnapshot.requesterId !== requesterId) {
      throw new ForbiddenException(
        'Solo quien inició la consulta puede contratar'
      );
    }
    await this.planLimits.assertServiceRequestLimit(inquirySnapshot.providerId);

    try {
      const outcome = await this.prisma.$transaction(async (tx) => {
        const inquiry = await tx.serviceInquiry.findUnique({
          where: { id: inquiryId },
          include: {
            service: {
              select: {
                id: true,
                userId: true,
                status: true,
                name: true,
                price: true,
                priceUnit: true,
                modalities: true,
                user: { select: { firstName: true, lastName: true } },
              },
            },
          },
        });
        if (!inquiry) {
          throw new NotFoundException('Consulta no encontrada');
        }
        if (inquiry.requesterId !== requesterId) {
          throw new ForbiddenException(
            'Solo quien inició la consulta puede contratar'
          );
        }

        const alreadyCreated = await tx.serviceRequest.findUnique({
          where: { inquiryId },
        });
        if (alreadyCreated) {
          return { request: alreadyCreated, created: false };
        }
        if (!['OPEN', 'RESPONDED'].includes(inquiry.status)) {
          throw new ConflictException(
            'Esta consulta ya no puede convertirse en contratación'
          );
        }

        const service = inquiry.service;
        const provider = await tx.user.findUnique({
          where: { id: inquiry.providerId },
          select: { isActive: true },
        });
        if (
          !service ||
          service.status !== ServiceStatus.ACTIVE ||
          !provider?.isActive
        ) {
          throw new ConflictException('El servicio ya no está disponible');
        }
        if (
          service.userId !== inquiry.providerId ||
          requesterId === service.userId
        ) {
          throw new ConflictException(
            'La consulta ya no coincide con el prestador del servicio'
          );
        }
        if (
          inquiry.modality &&
          service.modalities.length > 0 &&
          !service.modalities.includes(inquiry.modality)
        ) {
          throw new ConflictException(
            'La modalidad de la consulta ya no está disponible'
          );
        }

        const requester = await tx.user.findUnique({
          where: { id: requesterId },
          select: { firstName: true, lastName: true, email: true },
        });
        if (!requester) {
          throw new NotFoundException('No se encontró el usuario solicitante');
        }

        // Misma regla que createServiceRequest: una sola solicitud en curso
        // por cliente, servicio y prestador.
        const openRequest = await tx.serviceRequest.findFirst({
          where: {
            serviceId: service.id,
            providerId: service.userId,
            requesterId,
            status: { in: ServicesService.OPEN_REQUEST_STATUSES as any },
          },
          select: { id: true },
        });
        if (openRequest) {
          throw new BadRequestException(
            'Ya tienes una solicitud en curso para este servicio con este proveedor.'
          );
        }

        const phone = dto.clientPhone?.trim() || inquiry.clientPhone?.trim();
        if (!phone || !/^[+]?[\d\s()-]{7,20}$/.test(phone)) {
          throw new BadRequestException(
            'Debes confirmar un teléfono válido para contratar'
          );
        }
        // Fecha y hora en horario de Caracas (el servidor corre en UTC).
        const requestedDay = dto.preferredDate
          ? dto.preferredDate
          : inquiry.preferredDate
            ? caracasYmd(inquiry.preferredDate)
            : null;
        if (!requestedDay || !caracasYmdOf(requestedDay)) {
          throw new BadRequestException(
            'Debes indicar una fecha preferida para contratar'
          );
        }
        if (!isTodayOrFutureInCaracas(requestedDay)) {
          throw new BadRequestException(
            'La fecha preferida no puede estar en el pasado'
          );
        }
        const requestedDate = caracasDateTime(
          requestedDay,
          inquiry.preferredTime
        );

        const claimed = await tx.serviceInquiry.updateMany({
          where: {
            id: inquiryId,
            requesterId,
            status: { in: ['OPEN', 'RESPONDED'] },
          },
          data: { status: 'CONVERTED' },
        });
        if (claimed.count !== 1) {
          throw new ConflictException(
            'La consulta cambió; actualiza e intenta de nuevo'
          );
        }

        const providerName = [service.user.firstName, service.user.lastName]
          .join(' ')
          .trim();
        const clientName = [requester.firstName, requester.lastName]
          .join(' ')
          .trim();
        const createdRequest = await tx.serviceRequest.create({
          data: {
            inquiryId,
            serviceId: service.id,
            serviceName: service.name,
            providerId: service.userId,
            providerName,
            modality: inquiry.modality ?? 'ANY',
            preferredDate: requestedDate,
            address: inquiry.address,
            city: inquiry.city,
            clientName,
            clientPhone: phone,
            clientEmail: requester.email,
            description:
              dto.description?.trim() ||
              inquiry.message ||
              inquiry.providerResponse,
            price: service.price,
            priceUnit: service.priceUnit,
            requesterId,
          },
          include: { items: true },
        });
        return { request: createdRequest, created: true };
      });

      if (outcome.created) {
        this.notifications
          .notifyNewServiceRequest(
            outcome.request.providerId,
            outcome.request.clientName,
            outcome.request.serviceName
          )
          .catch(() => {});
      }
      return { ...outcome.request, alreadyApplied: !outcome.created };
    } catch (error) {
      // Una conversión concurrente puede ganar el índice único. Devolver su
      // resultado hace que los reintentos del cliente sean seguros.
      const isUniqueConflict =
        error &&
        typeof error === 'object' &&
        'code' in error &&
        error.code === 'P2002';
      if (isUniqueConflict || error instanceof ConflictException) {
        const winner = await this.prisma.serviceRequest.findUnique({
          where: { inquiryId },
        });
        if (winner && winner.requesterId === requesterId) {
          return { ...winner, alreadyApplied: true };
        }
      }
      throw error;
    }
  }

  async createServiceRequest(
    dto: CreateServiceRequestDto,
    requesterId: string
  ) {
    // La identidad del proveedor y los datos comerciales salen SIEMPRE de
    // la base de datos. Los campos legacy del DTO (providerId/providerName,
    // serviceName, price y priceUnit) se ignoran deliberadamente: el cliente
    // no puede elegir a otro proveedor ni alterar el precio del catálogo.
    const service = await this.prisma.service.findUnique({
      where: { id: dto.serviceId },
      select: {
        id: true,
        userId: true,
        status: true,
        name: true,
        price: true,
        priceUnit: true,
        modalities: true,
        user: { select: { firstName: true, lastName: true, isActive: true } },
      },
    });
    if (
      !service ||
      service.status !== ServiceStatus.ACTIVE ||
      !service.user.isActive
    ) {
      throw new NotFoundException(
        'El servicio no existe o ya no está disponible'
      );
    }
    const providerId = service.userId;
    const providerName = [service.user.firstName, service.user.lastName]
      .join(' ')
      .trim();
    if (requesterId === providerId) {
      throw new BadRequestException('No puedes solicitar tu propio servicio');
    }
    if (
      dto.modality &&
      service.modalities.length > 0 &&
      !service.modalities.includes(dto.modality)
    ) {
      throw new BadRequestException(
        'La modalidad seleccionada no está disponible para este servicio'
      );
    }
    const requester = await this.prisma.user.findUnique({
      where: { id: requesterId },
      select: { firstName: true, lastName: true, email: true },
    });
    if (!requester) {
      throw new NotFoundException('No se encontró el usuario solicitante');
    }
    const clientName = `${requester.firstName} ${requester.lastName}`.trim();

    // Evita que el mismo cliente le abra varias solicitudes seguidas al mismo proveedor
    // para el mismo servicio mientras ya tiene una en curso sin resolver.
    const duplicateWhere: Prisma.ServiceRequestWhereInput = {
      serviceId: dto.serviceId,
      providerId,
      status: { in: ServicesService.OPEN_REQUEST_STATUSES as any },
      requesterId,
    };
    const existingOpen = await this.prisma.serviceRequest.findFirst({
      where: duplicateWhere,
    });
    if (existingOpen) {
      throw new BadRequestException(
        'Ya tienes una solicitud en curso para este servicio con este proveedor. Espera a que el proveedor responda antes de enviar otra.'
      );
    }

    // Anti-spam: tope de solicitudes nuevas (a cualquier proveedor) en una ventana corta.
    const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
    const RATE_LIMIT_MAX = 5;
    const windowStart = new Date(Date.now() - RATE_LIMIT_WINDOW_MS);
    const recentCount = await this.prisma.serviceRequest.count({
      where: {
        createdAt: { gte: windowStart },
        requesterId,
      },
    });
    if (recentCount >= RATE_LIMIT_MAX) {
      throw new BadRequestException(
        'Has enviado demasiadas solicitudes en poco tiempo. Espera unos minutos antes de intentar de nuevo.'
      );
    }

    await this.planLimits.assertServiceRequestLimit(providerId);

    // Hora de Caracas: el servidor corre en UTC (ver caracas-date.util).
    const preferredDate = caracasDateTime(dto.preferredDate, dto.preferredTime);

    const request = await this.prisma.serviceRequest.create({
      data: {
        serviceId: dto.serviceId,
        serviceName: service.name,
        providerId,
        providerName,
        modality: dto.modality ?? 'ANY',
        preferredDate,
        address: dto.address,
        city: dto.city,
        clientName,
        clientPhone: dto.clientPhone,
        clientEmail: requester.email,
        description: dto.description,
        price: service.price,
        priceUnit: service.priceUnit,
        requesterId,
        items: dto.items?.length
          ? {
              create: dto.items.map((item, i) => ({
                fields: item.fields ?? {},
                notes: item.notes,
                photos: item.photos ?? [],
                videos: item.videos ?? [],
                sortOrder: i,
              })),
            }
          : undefined,
      },
      include: { items: true },
    });
    // Fire-and-forget notification to the provider
    this.notifications
      .notifyNewServiceRequest(providerId, clientName, service.name)
      .catch(() => {});
    return request;
  }

  // Resumen de solicitudes recibidas como proveedor, para el reporte de
  // negocio de un freelancer (equivalente a orderStats/expenseStats de
  // comercio, pero sobre ServiceRequest en vez de Order).
  async getMyServiceRequestsStats(providerId: string) {
    // Día y mes en la zona del negocio (no la del servidor): "completados
    // hoy" no cuenta lo cerrado anoche, y el ingreso del mes cambia de mes a
    // medianoche local.
    const now = new Date();
    const startOfToday = caracasDayStart(now);
    const startOfMonth = caracasMonthStart(now);
    const startOfPreviousMonth = caracasMonthStart(now, -1);

    const [
      total,
      active,
      completedToday,
      cancelled,
      closedThisMonth,
      closedPreviousMonth,
    ] = await Promise.all([
      this.prisma.serviceRequest.count({ where: { providerId } }),
      this.prisma.serviceRequest.count({
        where: {
          providerId,
          status: { in: ServicesService.OPEN_REQUEST_STATUSES as any },
        },
      }),
      this.prisma.serviceRequest.count({
        where: {
          providerId,
          status: 'CLOSED',
          statusUpdatedAt: { gte: startOfToday },
        },
      }),
      this.prisma.serviceRequest.count({
        where: { providerId, status: 'CANCELLED' },
      }),
      this.prisma.serviceRequest.findMany({
        where: {
          providerId,
          status: 'CLOSED',
          statusUpdatedAt: { gte: startOfMonth },
        },
        select: { price: true },
      }),
      this.prisma.serviceRequest.findMany({
        where: {
          providerId,
          status: 'CLOSED',
          statusUpdatedAt: { gte: startOfPreviousMonth, lt: startOfMonth },
        },
        select: { price: true },
      }),
    ]);

    const totalRevenue = toNumber(
      sum(closedThisMonth.map((r) => r.price ?? 0))
    );
    const avgTicket =
      closedThisMonth.length > 0
        ? Math.round((totalRevenue / closedThisMonth.length) * 100) / 100
        : 0;

    return {
      total,
      active,
      completedToday,
      cancelled,
      // Ingreso y ticket promedio del mes calendario (period); el servicio
      // se cobra en USD, la moneda base de la plataforma.
      totalRevenue,
      avgTicket,
      completedThisMonth: closedThisMonth.length,
      previousRevenue: toNumber(
        sum(closedPreviousMonth.map((r) => r.price ?? 0))
      ),
      currency: 'USD',
      period: {
        from: startOfMonth.toISOString(),
        to: now.toISOString(),
        timeZone: CARACAS_TIME_ZONE,
      },
    };
  }

  async getMyServiceRequests(
    userId: string,
    page = 1,
    limit = 20,
    asRole: 'provider' | 'client' = 'provider',
    filters: { status?: string; serviceId?: string; search?: string } = {}
  ) {
    limit = Math.min(100, Math.max(1, limit));
    const skip = (page - 1) * limit;
    const base: Prisma.ServiceRequestWhereInput =
      asRole === 'client' ? { requesterId: userId } : { providerId: userId };
    if (filters.serviceId) base.serviceId = filters.serviceId;
    const term = filters.search?.trim();
    if (term) {
      base.OR = [
        { clientName: { contains: term, mode: 'insensitive' } },
        { providerName: { contains: term, mode: 'insensitive' } },
        { serviceName: { contains: term, mode: 'insensitive' } },
      ];
    }
    // `status` admite varios valores separados por coma (un grupo de estados).
    const known = new Set(
      Object.keys(ServicesService.VALID_STATUS_TRANSITIONS)
    );
    const statuses = (filters.status ?? '')
      .split(',')
      .map((x) => x.trim())
      .filter((x) => known.has(x));
    const where: Prisma.ServiceRequestWhereInput = statuses.length
      ? { ...base, status: { in: statuses as any } }
      : base;
    const [data, total, grouped] = await Promise.all([
      this.prisma.serviceRequest.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          items: { orderBy: { sortOrder: 'asc' } },
          statusHistory: { orderBy: { createdAt: 'asc' }, take: 100 },
          etaHistory: { orderBy: { createdAt: 'desc' }, take: 50 },
        },
      }),
      this.prisma.serviceRequest.count({ where }),
      // Conteos por estado de TODA la vista (no de la página ni del filtro de
      // estado): alimentan los filtros y el resumen sin cargar todo.
      this.prisma.serviceRequest.groupBy({
        by: ['status'],
        where: base,
        _count: { _all: true },
      }),
    ]);
    const counts: Record<string, number> = {};
    for (const g of grouped) counts[g.status] = g._count._all;
    const withAvatars = await this.withAvatars(data);
    return {
      data: withAvatars.map((r) => withClientContactForViewer(r, userId)),
      total,
      counts,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  // providerId/requesterId no tienen FK formal a User en este modelo (providerId
  // es de un Service ajeno al dueño autenticado), así que el avatar se resuelve
  // en batch en memoria en lugar de vía include/relation de Prisma.
  private async withAvatars<
    T extends { providerId: string; requesterId: string | null },
  >(
    requests: T[]
  ): Promise<
    (T & {
      providerAvatar: string | null;
      providerUsername: string | null;
      clientAvatar: string | null;
    })[]
  > {
    const userIds = [
      ...new Set(
        requests.flatMap((r) =>
          [r.providerId, r.requesterId].filter((id): id is string => !!id)
        )
      ),
    ];
    if (userIds.length === 0)
      return requests.map((r) => ({
        ...r,
        providerAvatar: null,
        providerUsername: null,
        clientAvatar: null,
      }));

    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, avatar: true, username: true },
    });
    const avatarById = new Map(users.map((u) => [u.id, u.avatar]));
    const usernameById = new Map(users.map((u) => [u.id, u.username]));

    return requests.map((r) => ({
      ...r,
      providerAvatar: avatarById.get(r.providerId) ?? null,
      providerUsername: usernameById.get(r.providerId) ?? null,
      clientAvatar: r.requesterId
        ? (avatarById.get(r.requesterId) ?? null)
        : null,
    }));
  }

  // Autoriza y resuelve el filename de un archivo de media de una solicitud de servicio.
  // El archivo solo puede ser visto por el cliente, el proveedor de esa solicitud, o un admin/superadmin.
  async authorizeRequestMedia(
    filename: string,
    userId: string,
    userRole: Role
  ) {
    const relativePath = `/uploads/service-requests/${filename}`;
    const item = await this.prisma.serviceRequestItem.findFirst({
      where: {
        OR: [
          { photos: { has: relativePath } },
          { videos: { has: relativePath } },
        ],
      },
      select: {
        serviceRequest: { select: { providerId: true, requesterId: true } },
      },
    });
    if (!item) throw new NotFoundException('Archivo no encontrado');

    const isAdmin = userRole === Role.SUPERADMIN || userRole === Role.ADMIN;
    const { providerId, requesterId } = item.serviceRequest;
    if (!isAdmin && providerId !== userId && requesterId !== userId) {
      throw new ForbiddenException('No tienes permiso para ver este archivo');
    }
  }

  async getServiceRequest(id: string, userId: string) {
    const req = await this.prisma.serviceRequest.findUnique({
      where: { id },
      include: { items: { orderBy: { sortOrder: 'asc' } } },
    });
    if (!req) throw new NotFoundException('Solicitud no encontrada');
    if (req.providerId !== userId && req.requesterId !== userId)
      throw new ForbiddenException('No tienes permiso');

    const [avatarRow] = await this.withAvatars([req]);
    const withAvatar = withClientContactForViewer(avatarRow, userId);

    // Sugerencia de precio para el proveedor: solo tiene sentido antes de cerrar el trato.
    if (
      req.providerId === userId &&
      !isPositive(req.price) &&
      ['PENDING', 'SEEN'].includes(req.status)
    ) {
      const suggestion = await this.getSuggestedPrice(
        req.serviceId,
        req.providerId
      );
      return { ...withAvatar, ...suggestion };
    }

    return withAvatar;
  }

  // Promedio del precio realmente acordado en tratos cerrados anteriores para este
  // mismo servicio y proveedor — más útil que el precio de lista (Service.price),
  // que es estático y no refleja lo que de verdad se negoció.
  async getSuggestedPrice(serviceId: string, providerId: string) {
    const closed = await this.prisma.serviceRequest.findMany({
      where: { serviceId, providerId, status: 'CLOSED', price: { not: null } },
      select: { price: true },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    if (closed.length === 0)
      return { suggestedPrice: null, suggestedPriceBasedOn: 0 };
    const total = sum(closed.map((r) => r.price ?? 0));
    return {
      suggestedPrice: toNumber(div(total, closed.length), 0),
      suggestedPriceBasedOn: closed.length,
    };
  }

  // Transiciones válidas: el flujo solo avanza, nunca retrocede, y CLOSED/CANCELLED/REJECTED
  // son terminales. PENDING puede saltar directo a CONTACTED (el proveedor llamó sin pasar
  // por "visto" en la app). CANCELLED solo es alcanzable desde PENDING/SEEN (el cliente
  // cancela antes de que el proveedor invierta tiempo en contactarlo). REJECTED es la salida
  // del proveedor cuando no puede/quiere tomar el trabajo, también solo antes de CONTACTED.
  // CLOSED ya NO es alcanzable por el proveedor vía esta tabla — el único camino es que el
  // cliente confirme la finalización (confirmServiceRequestCompletion), que es donde se cobra
  // la comisión de plataforma; de lo contrario un proveedor podía cerrar el trato sin pagar fee.
  private static readonly VALID_STATUS_TRANSITIONS: Record<string, string[]> = {
    PENDING: ['SEEN', 'CONTACTED', 'REJECTED', 'CANCELLED'],
    SEEN: ['CONTACTED', 'REJECTED', 'CANCELLED'],
    CONTACTED: [
      'SCHEDULED',
      'PREPARING',
      'ON_THE_WAY',
      'IN_PROGRESS',
      'PAUSED',
      'AWAITING_DELIVERY',
    ],
    SCHEDULED: [
      'PREPARING',
      'ON_THE_WAY',
      'IN_PROGRESS',
      'PAUSED',
      'AWAITING_DELIVERY',
    ],
    PREPARING: [
      'SCHEDULED',
      'ON_THE_WAY',
      'IN_PROGRESS',
      'PAUSED',
      'AWAITING_DELIVERY',
    ],
    ON_THE_WAY: ['IN_PROGRESS', 'PAUSED', 'AWAITING_DELIVERY'],
    IN_PROGRESS: ['ON_THE_WAY', 'PAUSED', 'AWAITING_DELIVERY'],
    PAUSED: [
      'SCHEDULED',
      'PREPARING',
      'ON_THE_WAY',
      'IN_PROGRESS',
      'AWAITING_DELIVERY',
    ],
    AWAITING_DELIVERY: ['IN_PROGRESS', 'PAUSED'],
    CLOSED: [],
    CANCELLED: [],
    REJECTED: [],
  };

  // Estados desde los que cliente o proveedor pueden cancelar de común acuerdo
  // (siempre sin garantía retenida).
  private static readonly MUTUAL_CANCEL_STATUSES = [
    'CONTACTED',
    'SCHEDULED',
    'PREPARING',
    'PAUSED',
  ];
  private static readonly INQUIRY_REMIND_DAYS = 1;
  private static readonly INQUIRY_EXPIRE_DAYS = 14;
  private static readonly STALE_UNANSWERED_DAYS = 14;
  private static readonly STALE_ACCEPTED_DAYS = 30;

  private static readonly TERMINAL_STATUSES = [
    'CLOSED',
    'CANCELLED',
    'REJECTED',
  ];

  private assertValidStatusTransition(from: string, to: string) {
    // Un estado terminal no admite ningún cambio, ni siquiera a sí mismo: evita que
    // un doble-click reintente acciones (y sus efectos secundarios, ej. notificaciones).
    if (ServicesService.TERMINAL_STATUSES.includes(from)) {
      throw new ForbiddenException(
        `No puedes cambiar el estado de ${from} a ${to}`
      );
    }
    if (from === to) return;
    const allowed = ServicesService.VALID_STATUS_TRANSITIONS[from] ?? [];
    if (!allowed.includes(to)) {
      throw new ForbiddenException(
        `No puedes cambiar el estado de ${from} a ${to}`
      );
    }
  }

  /**
   * El precio de la solicitud es la base de la comisión y lo que el cliente
   * acepta pagar, así que el prestador no lo cambia a voluntad:
   * - antes de aceptar (PENDING/SEEN) puede cotizar libremente;
   * - ya aceptada (CONTACTED) puede fijar el precio acordado UNA vez;
   * - después, o con garantía retenida, solo cambia por una propuesta de
   *   aumento que el cliente apruebe (proposePriceChange).
   * Nunca puede quedar en cero ni cambiarse en una solicitud cerrada.
   */
  private assertDirectPriceChangeAllowed(
    req: { status: string; escrowStatus: string; priceQuotedAt?: Date | null },
    resultingStatus: string,
    newPrice: number
  ) {
    if (!(newPrice > 0)) {
      throw new BadRequestException('El precio debe ser mayor a cero');
    }
    const beforeAcceptance = ['PENDING', 'SEEN'].includes(req.status);
    const firstAgreedQuote =
      req.status === 'CONTACTED' &&
      !req.priceQuotedAt &&
      resultingStatus === 'CONTACTED';
    if (req.escrowStatus !== 'NONE') {
      throw new ForbiddenException(
        'Ya hay una garantía retenida por este precio. Para subirlo, envía una propuesta de aumento que el cliente deba aprobar.'
      );
    }
    if (!beforeAcceptance && !firstAgreedQuote) {
      throw new ForbiddenException(
        'El precio ya quedó acordado. Para subirlo, envía una propuesta de aumento que el cliente deba aprobar.'
      );
    }
  }

  async updateServiceRequest(
    id: string,
    userId: string,
    data: {
      status?: string;
      providerNotes?: string;
      price?: number;
      priceUnit?: string;
      estimatedStartAt?: string;
      estimatedCompletionAt?: string;
      statusReason?: string;
      etaReason?: string;
    }
  ) {
    const req = await this.prisma.serviceRequest.findUnique({ where: { id } });
    if (!req) throw new NotFoundException('Solicitud no encontrada');
    if (req.providerId !== userId)
      throw new ForbiddenException('No tienes permiso');
    const update: any = {};
    const etaFieldsProvided =
      data.estimatedStartAt !== undefined ||
      data.estimatedCompletionAt !== undefined;
    if (
      etaFieldsProvided &&
      ![
        'CONTACTED',
        'SCHEDULED',
        'PREPARING',
        'ON_THE_WAY',
        'IN_PROGRESS',
        'PAUSED',
        'AWAITING_DELIVERY',
      ].includes(req.status)
    ) {
      throw new ForbiddenException(
        'Solo puedes modificar el cronograma de un servicio aceptado y activo'
      );
    }
    const nextStart =
      data.estimatedStartAt !== undefined
        ? new Date(data.estimatedStartAt)
        : req.estimatedStartAt;
    const nextCompletion =
      data.estimatedCompletionAt !== undefined
        ? new Date(data.estimatedCompletionAt)
        : req.estimatedCompletionAt;
    if (
      nextStart &&
      nextCompletion &&
      nextCompletion.getTime() < nextStart.getTime()
    ) {
      throw new BadRequestException(
        'La fecha estimada de finalización debe ser posterior al inicio'
      );
    }
    if (data.estimatedStartAt !== undefined)
      update.estimatedStartAt = nextStart;
    if (data.estimatedCompletionAt !== undefined)
      update.estimatedCompletionAt = nextCompletion;
    if (data.status !== undefined) {
      // CANCELLED is client-only — provider cannot cancel on behalf of the client
      if (data.status === 'CANCELLED')
        throw new ForbiddenException(
          'Solo el cliente puede cancelar una solicitud'
        );
      // CLOSED is client-only — only confirmServiceRequestCompletion can close a request,
      // so the platform fee is always charged when a deal is marked as done.
      if (data.status === 'COMPLETION_PENDING')
        throw new ForbiddenException(
          'La finalización se registra mediante las confirmaciones de ambas partes'
        );
      if (data.status === 'CLOSED')
        throw new ForbiddenException(
          'Solo el cliente puede confirmar la finalización de una solicitud'
        );
      this.assertValidStatusTransition(req.status, data.status);
      // Con créditos de uso, aceptar es un paso aparte: el proveedor ve y
      // acepta el cargo por oportunidad (POST requests/:id/accept), que se
      // descuenta en la misma transacción que el cambio a CONTACTED.
      if (
        data.status === 'CONTACTED' &&
        req.status !== 'CONTACTED' &&
        this.leadFees.isEnabled()
      ) {
        throw new BadRequestException({
          message:
            'Para aceptar esta solicitud revisa y acepta el cargo por oportunidad.',
          errorCode: 'LEAD_FEE_ACCEPTANCE_REQUIRED',
        });
      }
      update.status = data.status;
      update.statusUpdatedAt = new Date();
    }
    if (data.providerNotes !== undefined)
      update.providerNotes = data.providerNotes;
    if (data.priceUnit !== undefined) update.priceUnit = data.priceUnit;

    // Reenviar el mismo precio (el editor lo manda siempre, aunque solo se
    // cambie la nota) no es un cambio y no pasa por la regla del precio.
    const priceChanged =
      data.price !== undefined &&
      !(req.price != null && toNumber(req.price) === data.price);
    if (data.price !== undefined) {
      if (priceChanged) {
        this.assertDirectPriceChangeAllowed(
          req,
          update.status ?? req.status,
          data.price
        );
        const feeConfig = await this.platformFees.resolveFeeConfig(
          'SERVICE_REQUEST',
          req.providerId
        );
        if (feeConfig?.payer === 'CLIENT') {
          const { feeAmount } = this.platformFees.calculateFee(
            data.price,
            feeConfig
          );
          update.price = data.price + feeAmount;
          update.platformFeeRate = feeConfig.rate;
          update.platformFeeAmount = feeAmount;
          update.platformFeePayer = 'CLIENT';
        } else {
          update.price = data.price;
        }
      } else {
        // Mismo precio: se conserva tal cual (ya incluye la comisión si la
        // paga el cliente; recalcularla la sumaría otra vez).
        update.price = toNumber(req.price);
      }

      // Aceptada la solicitud, este es el precio acordado: desde aquí solo
      // cambia por una propuesta que apruebe el cliente.
      if (priceChanged && (update.status ?? req.status) === 'CONTACTED') {
        update.priceQuotedAt = new Date();
      }

      // Retención de garantía: solo si el proveedor ofrece este servicio con
      // escrow, todavía no se retuvo nada para esta solicitud (evita
      // doble-retención si el precio se corrige más de una vez), y esta misma
      // llamada no está rechazando/cancelando la solicitud a la vez.
      const resultingStatus = update.status ?? req.status;
      const isTerminalNow =
        ServicesService.TERMINAL_STATUSES.includes(resultingStatus);
      if (req.escrowStatus === 'NONE' && !isTerminalNow) {
        const service = await this.prisma.service.findUnique({
          where: { id: req.serviceId },
          select: { hasEscrow: true },
        });
        // Pago Protegido apagado: el servicio se cobra directo, sin garantía.
        if (service?.hasEscrow && features.protectedPayments()) {
          if (!req.requesterId) {
            throw new BadRequestException(
              'Este servicio requiere garantía de plataforma; el cliente debe estar autenticado con una billetera.'
            );
          }
          try {
            await this.escrow.hold({
              entityType: 'SERVICE_REQUEST',
              entityId: id,
              payerId: req.requesterId,
              payeeId: req.providerId,
              deltaAmount: update.price,
            });
            update.escrowStatus = 'HELD';
            update.escrowAmount = update.price;
            update.escrowHeldAt = new Date();
          } catch (err) {
            // Solo el saldo insuficiente es recuperable por reintento
            // automático (hook de depósito + cron, ver 3.3b) — la solicitud
            // igual avanza (el proveedor ya fijó el precio) y queda
            // PENDING_FUNDS. Cualquier otro error (wallet inexistente,
            // congelada, suspendida) NO se puede resolver reintentando solo,
            // así que se propaga como falla real de la transición.
            if (!(err instanceof InsufficientEscrowFundsError)) throw err;
            update.escrowStatus = 'PENDING_FUNDS';
            update.escrowAmount = update.price;
            this.notifications
              .notifyEscrowFundsNeeded(
                req.requesterId,
                req.providerName,
                req.serviceName,
                update.price
              )
              .catch(() => {});
          }
        }
      }
    }

    // Reembolsa la garantía si ya estaba retenida/pendiente y esta misma
    // llamada rechaza la solicitud (edge case: precio y rechazo en un solo
    // request). En el flujo normal REJECTED solo es alcanzable desde
    // PENDING/SEEN, antes de que exista nada que retener — esto es solo
    // defensa en profundidad, no-op si no hay escrow que devolver.
    if (data.status === 'REJECTED' && req.requesterId) {
      if (update.escrowStatus === 'HELD' && update.escrowAmount) {
        await this.escrow.refund({
          entityType: 'SERVICE_REQUEST',
          entityId: id,
          payerId: req.requesterId,
          amount: update.escrowAmount,
        });
        update.escrowStatus = 'REFUNDED';
      } else if (update.escrowStatus === 'PENDING_FUNDS') {
        update.escrowStatus = 'NONE';
        update.escrowAmount = null;
      }
    }

    const updated = await this.prisma.serviceRequest.update({
      where: { id },
      data: update,
    });

    if (priceChanged && update.price !== undefined) {
      await this.prisma.serviceRequestPriceHistory.create({
        data: {
          serviceRequestId: id,
          previousPrice: req.price ?? null,
          newPrice: update.price,
          changedBy: userId,
        },
      });
    }

    const etaChanged =
      (data.estimatedStartAt !== undefined &&
        new Date(data.estimatedStartAt).getTime() !==
          (req.estimatedStartAt?.getTime?.() ?? null)) ||
      (data.estimatedCompletionAt !== undefined &&
        new Date(data.estimatedCompletionAt).getTime() !==
          (req.estimatedCompletionAt?.getTime?.() ?? null));
    if (etaChanged) {
      await this.prisma.serviceRequestEtaHistory.create({
        data: {
          serviceRequestId: id,
          previousEstimatedStartAt: req.estimatedStartAt ?? null,
          newEstimatedStartAt:
            update.estimatedStartAt ?? req.estimatedStartAt ?? null,
          previousEstimatedCompletionAt: req.estimatedCompletionAt ?? null,
          newEstimatedCompletionAt:
            update.estimatedCompletionAt ?? req.estimatedCompletionAt ?? null,
          reason: data.etaReason?.trim() || null,
          changedBy: userId,
        },
      });
    }

    if (data.status !== undefined && data.status !== req.status) {
      await this.prisma.serviceRequestStatusHistory.create({
        data: {
          serviceRequestId: id,
          previousStatus: req.status,
          newStatus: data.status as any,
          changedBy: userId,
          ...(data.statusReason?.trim()
            ? { reason: data.statusReason.trim() }
            : {}),
        },
      });

      if (
        req.requesterId &&
        [
          'SEEN',
          'CONTACTED',
          'SCHEDULED',
          'PREPARING',
          'ON_THE_WAY',
          'IN_PROGRESS',
          'PAUSED',
          'AWAITING_DELIVERY',
        ].includes(data.status)
      ) {
        this.notifications
          .notifyServiceRequestStatusChanged(
            req.requesterId,
            req.providerName,
            req.serviceName,
            data.status as any,
            data.statusReason
          )
          .catch(() => {});
      }

      if (req.requesterId && data.status === 'REJECTED') {
        this.notifications
          .notifyServiceRequestRejected(
            req.requesterId,
            req.providerName,
            req.serviceName,
            data.statusReason
          )
          .catch(() => {});
      }

      // Cualquier propuesta de aumento aún pendiente de respuesta del cliente deja de
      // tener sentido si la solicitud llega a un estado terminal — invalidarla evita
      // que el cliente apruebe un aumento sobre un trato ya cerrado/cancelado/rechazado.
      if (ServicesService.TERMINAL_STATUSES.includes(data.status)) {
        this.reputation
          .recalculate('PROFESSIONAL', req.providerId)
          .catch(() => {});

        const invalidated =
          await this.prisma.serviceRequestPriceChangeProposal.updateMany({
            where: { serviceRequestId: id, status: 'PENDING' },
            data: { status: 'INVALIDATED', resolvedAt: new Date() },
          });
        if (invalidated.count > 0) {
          this.notifications
            .notifyPriceChangeProposalInvalidated(
              req.providerId,
              req.serviceName
            )
            .catch(() => {});
        }
      }
    }

    if (etaChanged && req.requesterId) {
      this.notifications
        .notifyServiceRequestEtaChanged(
          req.requesterId,
          req.providerName,
          req.serviceName,
          update.estimatedStartAt ?? req.estimatedStartAt ?? null,
          update.estimatedCompletionAt ?? req.estimatedCompletionAt ?? null
        )
        .catch(() => {});
    }

    return withClientContactForViewer(updated, userId);
  }

  // Empuja al cliente a dejar una reseña verificada apenas se cierra el trato,
  // en vez de depender de que la descubra por su cuenta al visitar el perfil.
  private async sendReviewReminder(
    clientId: string,
    providerId: string,
    providerName: string
  ) {
    const provider = await this.prisma.user.findUnique({
      where: { id: providerId },
      select: { username: true },
    });
    return this.notifications.notifyReviewReminder(
      clientId,
      providerName,
      provider?.username
    );
  }

  /** Cotización del cargo por oportunidad (créditos de uso) antes de aceptar. */
  async getLeadFeeQuote(id: string, providerId: string) {
    return this.leadFees.quote(id, providerId);
  }

  /**
   * El proveedor acepta la solicitud y el cargo por oportunidad que vio en la
   * cotización. Pasa a CONTACTED y se descuentan los créditos en la misma
   * transacción; después se avisa al cliente, igual que con el PATCH.
   */
  async acceptServiceRequestWithLeadFee(
    id: string,
    providerId: string,
    presented: { policyVersion: string; leadFee: number }
  ) {
    await this.leadFees.accept(id, providerId, presented);
    const updated = await this.prisma.serviceRequest.findUniqueOrThrow({
      where: { id },
    });
    if (updated.requesterId) {
      this.notifications
        .notifyServiceRequestStatusChanged(
          updated.requesterId,
          updated.providerName,
          updated.serviceName,
          'CONTACTED'
        )
        .catch(() => {});
    }
    return withClientContactForViewer(updated, providerId);
  }

  async updateServiceRequestStatus(id: string, userId: string, status: string) {
    return this.updateServiceRequest(id, userId, { status });
  }

  // El cliente declara que recibió el servicio. La solicitud solo se cierra
  // cuando también existe la declaración del prestador.
  /**
   * Cierra la solicitud: cobra la comisión y libera la garantía. La confirma el
   * cliente (`userId`) o, con `auto`, el cierre automático cuando el proveedor
   * marcó el trabajo terminado y el cliente no respondió en
   * AUTO_CLOSE_AFTER_MS (ver closeUnconfirmedCompletions).
   */
  async confirmServiceRequestCompletion(
    id: string,
    userId: string | null,
    options: { auto?: boolean } = {}
  ) {
    if (options.auto) {
      return this.finalizeServiceRequestCompletion(id, null, { auto: true });
    }
    const req = await this.prisma.serviceRequest.findUnique({ where: { id } });
    if (!req) throw new NotFoundException('Solicitud no encontrada');
    if (!userId || req.requesterId !== userId)
      throw new ForbiddenException('No tienes permiso');
    const activeStatuses = [
      'CONTACTED',
      'SCHEDULED',
      'PREPARING',
      'ON_THE_WAY',
      'IN_PROGRESS',
      'PAUSED',
      'AWAITING_DELIVERY',
      'COMPLETION_PENDING',
    ];
    if (!activeStatuses.includes(req.status))
      throw new ForbiddenException(
        'El servicio todavía no está en una etapa que permita confirmar su recepción'
      );
    if (req.escrowStatus === 'DISPUTED')
      throw new ConflictException(
        'Hay una disputa abierta: soporte está revisando el caso'
      );
    const declared = await this.declareCompletion(
      id,
      'requester',
      userId,
      'El cliente declaró que recibió el servicio'
    );
    if (declared.alreadyBoth) {
      return this.finalizeServiceRequestCompletion(id, userId);
    }
    if (!declared.declared) return declared.request;
    if (declared.bothDeclared) {
      return this.finalizeServiceRequestCompletion(id, userId);
    }
    this.notifications
      .notifyServiceRequestRequesterCompleted(
        req.providerId,
        req.clientName,
        req.serviceName,
        id
      )
      .catch(() => {});
    return declared.request;
  }

  /**
   * Registra la declaración de finalización de una de las partes con
   * compare-and-set: la fila solo cambia si esa parte todavía no declaró y la
   * solicitud sigue en el estado que se leyó (y sin disputa). El cambio de
   * estado y su historial van en una sola transacción. Si la otra parte
   * declaró a la vez y movió el estado, se vuelve a leer y se reintenta, así
   * que las dos declaraciones simultáneas convergen sin pisarse.
   */
  private async declareCompletion(
    id: string,
    role: 'requester' | 'provider',
    actorId: string,
    reason: string
  ): Promise<{
    declared: boolean;
    bothDeclared: boolean;
    alreadyBoth: boolean;
    request: any;
  }> {
    const field =
      role === 'requester' ? 'requesterCompletedAt' : 'providerCompletedAt';
    const otherField =
      role === 'requester' ? 'providerCompletedAt' : 'requesterCompletedAt';
    const nextStatus = 'COMPLETION_PENDING';

    for (let attempt = 0; attempt < 3; attempt++) {
      const req: any = await this.prisma.serviceRequest.findUnique({
        where: { id },
      });
      if (!req) throw new NotFoundException('Solicitud no encontrada');
      // Ya declaró (otra petición, o esta misma repetida): no se escribe nada.
      if (req[field]) {
        return {
          declared: false,
          bothDeclared: false,
          alreadyBoth: Boolean(req[otherField]) && req.status !== 'CLOSED',
          request: req,
        };
      }
      if (!DECLARABLE_STATUSES.includes(req.status))
        throw new ConflictException('La solicitud ya cambió de estado');
      if (req.escrowStatus === 'DISPUTED')
        throw new ConflictException(
          'Hay una disputa abierta: soporte está revisando el caso'
        );

      const now = new Date();
      const won = await this.prisma.$transaction(async (tx) => {
        const claim = await tx.serviceRequest.updateMany({
          where: {
            id,
            status: req.status,
            escrowStatus: req.escrowStatus,
            [field]: null,
          },
          data: {
            [field]: now,
            completionDeadlineAt:
              req.completionDeadlineAt ??
              new Date(now.getTime() + AUTO_CLOSE_AFTER_MS),
            status: nextStatus,
            statusUpdatedAt:
              req.status === nextStatus ? req.statusUpdatedAt : now,
          },
        });
        if (claim.count !== 1) return false;
        if (req.status !== nextStatus) {
          await tx.serviceRequestStatusHistory.create({
            data: {
              serviceRequestId: id,
              previousStatus: req.status,
              newStatus: nextStatus,
              changedBy: actorId,
              reason,
            },
          });
        }
        return true;
      });
      if (!won) continue; // la otra parte cambió el estado a la vez: reintenta

      const latest: any = await this.prisma.serviceRequest.findUnique({
        where: { id },
      });
      return {
        declared: true,
        bothDeclared: Boolean(latest?.[otherField] ?? req[otherField]),
        alreadyBoth: false,
        request: { ...req, ...latest, [field]: now, status: nextStatus },
      };
    }
    throw new ConflictException(
      'La solicitud está cambiando; intenta de nuevo en un momento'
    );
  }

  private async finalizeServiceRequestCompletion(
    id: string,
    actorId: string | null,
    options: { auto?: boolean } = {}
  ) {
    const req = await this.prisma.serviceRequest.findUnique({ where: { id } });
    if (!req) throw new NotFoundException('Solicitud no encontrada');
    if (
      !options.auto &&
      (!actorId || (req.requesterId !== actorId && req.providerId !== actorId))
    )
      throw new ForbiddenException('No tienes permiso');
    if (!['CONTACTED', 'COMPLETION_PENDING'].includes(req.status))
      throw new ForbiddenException(
        'Solo puedes finalizar un servicio en curso'
      );
    // Con una disputa abierta no se cierra por ninguna vía (manual o cron).
    if (req.escrowStatus === 'DISPUTED')
      throw new ConflictException(
        'Hay una disputa abierta: soporte está revisando el caso'
      );
    const autoCloseAt =
      req.completionDeadlineAt ??
      (req.providerCompletedAt
        ? new Date(req.providerCompletedAt.getTime() + AUTO_CLOSE_AFTER_MS)
        : null);
    const bothPartiesConfirmed =
      Boolean(req.providerCompletedAt) && Boolean(req.requesterCompletedAt);
    if (
      options.auto &&
      ((!bothPartiesConfirmed && (!autoCloseAt || autoCloseAt > new Date())) ||
        req.escrowStatus === 'PENDING_FUNDS')
    ) {
      throw new ConflictException(
        'La solicitud no se puede cerrar automáticamente'
      );
    }

    // Resolve fee before starting any write so we don't mark CLOSED on a fee error
    let feeData: { feeAmount: number; feeConfig: any } | null = null;
    if (!req.platformFeePayer && isPositive(req.price)) {
      const feeConfig = await this.platformFees.resolveFeeConfig(
        'SERVICE_REQUEST',
        req.providerId
      );
      if (feeConfig?.payer === 'PROVIDER') {
        feeData = {
          feeAmount: this.platformFees.calculateFee(req.price, feeConfig)
            .feeAmount,
          feeConfig,
        };
      }
    }

    const escrowHeld =
      req.escrowStatus === 'HELD' && isPositive(req.escrowAmount);
    const clientFee =
      req.platformFeePayer === 'CLIENT' && isPositive(req.platformFeeAmount)
        ? req.platformFeeAmount
        : null;

    // Toma la solicitud (estado actual → CLOSED) ANTES de mover dinero: dos
    // cierres a la vez (las dos partes confirmando, o la confirmación y el
    // cierre automático) no cobran la comisión ni liberan la garantía dos
    // veces. Si algo falla más abajo, se devuelve al estado anterior para que
    // se pueda reintentar.
    const claimed = await this.prisma.serviceRequest.updateMany({
      where: { id, status: req.status, escrowStatus: req.escrowStatus },
      data: { status: 'CLOSED', statusUpdatedAt: new Date() },
    });
    if (claimed.count !== 1) {
      throw new ConflictException('La solicitud ya cambió de estado');
    }
    let updated: any;
    try {
      await this.settleCompletionFinancials(
        req,
        feeData,
        escrowHeld,
        clientFee
      );

      // Si el escrow seguía PENDING_FUNDS (el cliente nunca alcanzó a cubrir la
      // garantía) hay que cerrarlo acá mismo — de lo contrario el cron/hook de
      // reintento seguiría encontrando esta solicitud ya CLOSED y le cobraría al
      // cliente retroactivamente un servicio ya cerrado, sin volver a liberar
      // nada al proveedor (releaseEscrow solo se dispara desde este método).
      const escrowResolution =
        req.escrowStatus === 'HELD'
          ? { escrowStatus: 'RELEASED' as const }
          : req.escrowStatus === 'PENDING_FUNDS'
            ? { escrowStatus: 'NONE' as const, escrowAmount: null }
            : {};

      // Cierre y registro de historial juntos: o quedan los dos o ninguno.
      updated = await this.prisma.$transaction(async (tx) => {
        const row = await tx.serviceRequest.update({
          where: { id },
          data: {
            status: 'CLOSED',
            statusUpdatedAt: new Date(),
            ...escrowResolution,
            ...(feeData
              ? {
                  platformFeeRate: feeData.feeConfig.rate,
                  platformFeeAmount: feeData.feeAmount,
                  platformFeePayer: 'PROVIDER',
                }
              : {}),
          },
        });
        await tx.serviceRequestStatusHistory.create({
          data: {
            serviceRequestId: id,
            previousStatus: req.status,
            newStatus: 'CLOSED',
            // null = cierre automático (ver el modelo).
            changedBy: options.auto ? null : actorId,
          },
        });
        return row;
      });
    } catch (err) {
      // El cierre no se completó: se devuelve la solicitud al estado anterior
      // para reintentar. Reintentar es seguro: la comisión se registra con una
      // referencia única (FEE-SVC-<id>) y la garantía ya liberada se detecta y
      // no se libera dos veces (ver settleCompletionFinancials). Si ni siquiera
      // se puede devolver, queda CLOSED con la garantía retenida y el cron
      // (recoverStuckClosures) la termina de resolver.
      await this.prisma.serviceRequest
        .updateMany({
          where: { id, status: 'CLOSED' },
          data: { status: req.status, statusUpdatedAt: req.statusUpdatedAt },
        })
        .catch(() => {});
      throw err;
    }

    const clientId = req.requesterId;
    if (clientId) {
      this.sendReviewReminder(clientId, req.providerId, req.providerName).catch(
        () => {}
      );
    }

    return updated;
  }

  /**
   * Mueve el dinero del cierre. Cada efecto es idempotente, así que repetirlo
   * tras un fallo parcial no duplica nada:
   *  - comisión: referencia única FEE-SVC-<id> (y la de créditos consulta la
   *    misma referencia antes de descontar);
   *  - garantía: si ya figura liberada (se liberó y falló un paso posterior),
   *    no se vuelve a liberar.
   */
  private async settleCompletionFinancials(
    req: any,
    feeData: { feeAmount: number; feeConfig: any } | null,
    escrowHeld: boolean,
    clientFee: any
  ) {
    const id = req.id as string;
    // Solicitud aceptada con cargo por oportunidad (créditos de uso): la
    // comisión se descuenta en créditos. Con garantía retenida se sigue
    // descontando de lo liberado; sin créditos suficientes, cae al estado de
    // cuenta — al cliente no se le bloquea el cierre.
    const paidInCredits =
      !escrowHeld &&
      (await this.leadFees.chargeSuccessFeeInCredits({
        serviceRequestId: id,
        providerId: req.providerId,
        feeAmount: feeData?.feeAmount ?? (clientFee ? toNumber(clientFee) : 0),
        metadata: {
          serviceRequestId: id,
          ...(clientFee ? { payer: 'CLIENT' } : {}),
        },
      }));

    // Con garantía retenida, la comisión se descuenta de lo que se libera
    // (abajo): ya queda cobrada y no va al estado de cuenta.
    if (feeData && !paidInCredits) {
      await this.platformFees.chargeProviderFee(
        'SERVICE_REQUEST',
        req.providerId,
        feeData.feeAmount,
        `FEE-SVC-${id}`,
        { serviceRequestId: id },
        { collected: escrowHeld }
      );
    }

    // Comisión que pagó el cliente (ya incluida en el precio): el proveedor la
    // recibió junto con el pago, así que se le registra a él. Con garantía se
    // descuenta de lo liberado (COLLECTED); sin garantía va a su estado de
    // cuenta.
    if (clientFee && !paidInCredits) {
      await this.platformFees.chargeProviderFee(
        'SERVICE_REQUEST',
        req.providerId,
        toNumber(clientFee),
        `FEE-SVC-${id}`,
        { serviceRequestId: id, payer: 'CLIENT' },
        { collected: escrowHeld }
      );
    }

    // Libera la garantía al proveedor, neto de la comisión (la paguen el
    // proveedor o el cliente): esa retención ES el cobro (registrado arriba
    // como COLLECTED), no se factura de nuevo en su estado de cuenta.
    if (escrowHeld) {
      const projection = await this.escrow
        .getByEntity('SERVICE_REQUEST', id)
        .catch(() => null);
      if (projection?.status === 'RELEASED') return; // ya liberada: no repetir
      const feeWithheld = feeData?.feeAmount ?? clientFee ?? 0;
      const releaseAmount = sub(req.escrowAmount!, feeWithheld);
      if (gt(releaseAmount, 0)) {
        await this.escrow.release({
          entityType: 'SERVICE_REQUEST',
          entityId: id,
          payeeId: req.providerId,
          amount: releaseAmount,
        });
      }
    }
  }

  /**
   * Cron: solicitudes que quedaron CLOSED con la garantía todavía retenida
   * (el cierre se interrumpió y ni siquiera se pudo devolver al estado
   * anterior). Se reintenta el movimiento de dinero —idempotente— y se deja
   * la garantía resuelta; hasta entonces la solicitud sigue identificable por
   * ese estado y no se da por resuelta financieramente.
   */
  async recoverStuckClosures(now = new Date()) {
    const stuck = await this.prisma.serviceRequest.findMany({
      where: {
        status: 'CLOSED',
        escrowStatus: 'HELD',
        // Margen para no pisar un cierre que todavía está en curso.
        statusUpdatedAt: { lte: new Date(now.getTime() - 10 * 60 * 1000) },
      },
      take: 100,
    });
    let recovered = 0;
    for (const req of stuck) {
      try {
        let feeData: { feeAmount: number; feeConfig: any } | null = null;
        if (!req.platformFeePayer && isPositive(req.price)) {
          const feeConfig = await this.platformFees.resolveFeeConfig(
            'SERVICE_REQUEST',
            req.providerId
          );
          if (feeConfig?.payer === 'PROVIDER') {
            feeData = {
              feeAmount: this.platformFees.calculateFee(req.price, feeConfig)
                .feeAmount,
              feeConfig,
            };
          }
        }
        const clientFee =
          req.platformFeePayer === 'CLIENT' && isPositive(req.platformFeeAmount)
            ? req.platformFeeAmount
            : null;
        await this.settleCompletionFinancials(req, feeData, true, clientFee);
        const closedBefore =
          await this.prisma.serviceRequestStatusHistory.findFirst({
            where: { serviceRequestId: req.id, newStatus: 'CLOSED' },
            select: { id: true },
          });
        await this.prisma.$transaction(async (tx) => {
          const done = await tx.serviceRequest.updateMany({
            where: { id: req.id, status: 'CLOSED', escrowStatus: 'HELD' },
            data: {
              escrowStatus: 'RELEASED',
              ...(feeData
                ? {
                    platformFeeRate: feeData.feeConfig.rate,
                    platformFeeAmount: feeData.feeAmount,
                    platformFeePayer: 'PROVIDER',
                  }
                : {}),
            },
          });
          if (done.count === 1 && !closedBefore) {
            await tx.serviceRequestStatusHistory.create({
              data: {
                serviceRequestId: req.id,
                previousStatus: 'COMPLETION_PENDING',
                newStatus: 'CLOSED',
                changedBy: null,
                reason: 'Cierre recuperado tras un fallo parcial',
              },
            });
          }
        });
        recovered++;
      } catch (err) {
        this.logger.warn(
          `No se pudo recuperar el cierre de la solicitud ${req.id}: ${(err as Error).message}`
        );
      }
    }
    return { checked: stuck.length, recovered };
  }

  // El cliente (requester) cancela su propia solicitud antes de que el proveedor
  // invierta tiempo contactándolo. Solo válido desde PENDING/SEEN — en el flujo
  // normal esto es antes de que exista precio/escrow (se fijan en CONTACTED),
  // pero el reembolso condicional de abajo es defensa en profundidad por si
  // las transiciones válidas cambian más adelante.
  async cancelServiceRequest(id: string, userId: string, reason?: string) {
    const req = await this.prisma.serviceRequest.findUnique({ where: { id } });
    if (!req) throw new NotFoundException('Solicitud no encontrada');
    const isRequester = req.requesterId === userId;
    const isProvider = req.providerId === userId;
    if (!isRequester && !isProvider)
      throw new ForbiddenException('No tienes permiso');
    // Antes de que el proveedor acepte, solo el cliente cancela (el proveedor
    // rechaza). Ya aceptada y sin dinero retenido ni en juego, cualquiera de
    // los dos puede salirse del trato: antes quedaba abierta para siempre y,
    // por la regla de duplicados, el cliente no podía pedir ese servicio otra
    // vez. Con garantía el camino es la disputa.
    if (ServicesService.MUTUAL_CANCEL_STATUSES.includes(req.status)) {
      if (req.escrowStatus !== 'NONE') {
        throw new ForbiddenException(
          'Esta solicitud tiene una garantía: ábrela como disputa o espera a que se resuelva.'
        );
      }
      if (req.providerCompletedAt) {
        throw new ForbiddenException(
          'El proveedor ya marcó el trabajo como terminado: confírmalo o repórtalo.'
        );
      }
    } else {
      if (!isRequester) throw new ForbiddenException('No tienes permiso');
      this.assertValidStatusTransition(req.status, 'CANCELLED');
    }

    // Toma la solicitud (estado actual → CANCELLED) antes de reembolsar: dos
    // cancelaciones a la vez no reembolsan dos veces. Si el reembolso falla se
    // devuelve al estado anterior para poder reintentar.
    const claimed = await this.prisma.serviceRequest.updateMany({
      where: { id, status: req.status, escrowStatus: req.escrowStatus },
      data: { status: 'CANCELLED', statusUpdatedAt: new Date() },
    });
    if (claimed.count !== 1) {
      throw new ConflictException('La solicitud ya cambió de estado');
    }

    const escrowUpdate: any = {};
    if (req.escrowStatus === 'HELD' && isPositive(req.escrowAmount)) {
      try {
        await this.escrow.refund({
          entityType: 'SERVICE_REQUEST',
          entityId: id,
          payerId: userId,
          amount: req.escrowAmount,
        });
      } catch (err) {
        await this.prisma.serviceRequest
          .updateMany({
            where: { id, status: 'CANCELLED' },
            data: { status: req.status, statusUpdatedAt: req.statusUpdatedAt },
          })
          .catch(() => {});
        throw err;
      }
      escrowUpdate.escrowStatus = 'REFUNDED';
    } else if (req.escrowStatus === 'PENDING_FUNDS') {
      escrowUpdate.escrowStatus = 'NONE';
      escrowUpdate.escrowAmount = null;
    }

    const updated = await this.prisma.serviceRequest.update({
      where: { id },
      data: {
        status: 'CANCELLED',
        statusUpdatedAt: new Date(),
        ...escrowUpdate,
      },
    });

    await this.prisma.serviceRequestStatusHistory.create({
      data: {
        serviceRequestId: id,
        previousStatus: req.status,
        newStatus: 'CANCELLED',
        changedBy: userId,
        ...(reason?.trim() ? { reason: reason.trim() } : {}),
      },
    });

    if (isRequester) {
      this.notifications
        .notifyServiceRequestCancelled(
          req.providerId,
          req.clientName,
          req.serviceName,
          reason
        )
        .catch(() => {});
    } else if (req.requesterId) {
      this.notifications
        .notifyServiceRequestCancelledByProvider(
          req.requesterId,
          req.providerName,
          req.serviceName,
          reason
        )
        .catch(() => {});
    }

    return updated;
  }

  // Cron: una consulta sin respuesta le avisa al prestador a las 24 h (una
  // vez) y se cierra sola a los 14 días, para que el cliente no quede esperando
  // ni bloqueado por «ya tienes una consulta abierta».
  async handleStaleInquiries(now = new Date()) {
    const day = 24 * 60 * 60 * 1000;
    const remindBefore = new Date(
      now.getTime() - ServicesService.INQUIRY_REMIND_DAYS * day
    );
    const expireBefore = new Date(
      now.getTime() - ServicesService.INQUIRY_EXPIRE_DAYS * day
    );

    const toRemind = await this.prisma.serviceInquiry.findMany({
      where: {
        status: 'OPEN',
        reminderSentAt: null,
        createdAt: { lte: remindBefore, gt: expireBefore },
      },
      select: {
        id: true,
        providerId: true,
        service: { select: { name: true } },
      },
      take: 200,
    });
    let reminded = 0;
    for (const inq of toRemind) {
      const claimed = await this.prisma.serviceInquiry.updateMany({
        where: { id: inq.id, status: 'OPEN', reminderSentAt: null },
        data: { reminderSentAt: now },
      });
      if (claimed.count !== 1) continue;
      reminded++;
      this.notifications
        .notifyServiceInquiryUnanswered(
          inq.providerId,
          inq.service.name,
          inq.id
        )
        .catch(() => {});
    }

    const stale = await this.prisma.serviceInquiry.findMany({
      where: { status: 'OPEN', createdAt: { lte: expireBefore } },
      select: {
        id: true,
        requesterId: true,
        service: { select: { name: true } },
      },
      take: 200,
    });
    let expired = 0;
    for (const inq of stale) {
      const claimed = await this.prisma.serviceInquiry.updateMany({
        where: { id: inq.id, status: 'OPEN' },
        data: {
          status: 'CLOSED',
          closeReason: 'El prestador no respondió a tiempo',
        },
      });
      if (claimed.count !== 1) continue;
      expired++;
      this.notifications
        .notifyServiceInquiryExpired(inq.requesterId, inq.service.name, inq.id)
        .catch(() => {});
    }
    return { reminded, expired };
  }

  // Cron: segundo aviso de reseña a los 3 días del cierre (el primero sale al
  // cerrar). Solo si el cliente aún no calificó al prestador; se manda una vez.
  async sendReviewFollowUps(now = new Date()) {
    const day = 24 * 60 * 60 * 1000;
    const due = await this.prisma.serviceRequest.findMany({
      where: {
        status: 'CLOSED',
        requesterId: { not: null },
        reviewReminderSentAt: null,
        statusUpdatedAt: {
          lte: new Date(now.getTime() - 3 * day),
          gt: new Date(now.getTime() - 21 * day),
        },
      },
      select: {
        id: true,
        requesterId: true,
        providerId: true,
        providerName: true,
      },
      take: 200,
    });
    if (due.length === 0) return { sent: 0 };
    const reviewed = await this.prisma.review.findMany({
      where: {
        authorId: { in: due.map((d) => d.requesterId!) },
        targetId: { in: due.map((d) => d.providerId) },
      },
      select: { authorId: true, targetId: true },
    });
    const done = new Set(reviewed.map((r) => `${r.authorId}:${r.targetId}`));
    const usernames = new Map(
      (
        await this.prisma.user.findMany({
          where: { id: { in: [...new Set(due.map((d) => d.providerId))] } },
          select: { id: true, username: true },
        })
      ).map((u) => [u.id, u.username])
    );
    let sent = 0;
    for (const r of due) {
      const claimed = await this.prisma.serviceRequest.updateMany({
        where: { id: r.id, reviewReminderSentAt: null },
        data: { reviewReminderSentAt: now },
      });
      if (claimed.count !== 1) continue;
      if (done.has(`${r.requesterId}:${r.providerId}`)) continue;
      sent++;
      this.notifications
        .notifyReviewReminderFollowUp(
          r.requesterId!,
          r.providerName,
          usernames.get(r.providerId)
        )
        .catch(() => {});
    }
    return { sent };
  }

  // Cron: solicitudes sin dinero de por medio que nadie mueve. Sin esto una
  // solicitud abandonada quedaba abierta para siempre y bloqueaba al cliente.
  // Solo escrowStatus NONE y sin trabajo terminado; el estado EN PROGRESO no
  // vence (un trabajo largo es normal).
  async expireInactiveRequests(now = new Date()) {
    const day = 24 * 60 * 60 * 1000;
    const rules: { statuses: string[]; days: number }[] = [
      {
        statuses: ['PENDING', 'SEEN'],
        days: ServicesService.STALE_UNANSWERED_DAYS,
      },
      {
        statuses: ['CONTACTED', 'SCHEDULED', 'PREPARING', 'PAUSED'],
        days: ServicesService.STALE_ACCEPTED_DAYS,
      },
    ];
    let expired = 0;
    for (const rule of rules) {
      const cutoff = new Date(now.getTime() - rule.days * day);
      const stale = await this.prisma.serviceRequest.findMany({
        where: {
          status: { in: rule.statuses as any },
          escrowStatus: 'NONE',
          providerCompletedAt: null,
          OR: [
            { statusUpdatedAt: { lte: cutoff } },
            { statusUpdatedAt: null, createdAt: { lte: cutoff } },
          ],
        },
        select: {
          id: true,
          status: true,
          providerId: true,
          requesterId: true,
          serviceName: true,
        },
        take: 200,
      });
      for (const req of stale) {
        try {
          const claimed = await this.prisma.serviceRequest.updateMany({
            where: { id: req.id, status: req.status, escrowStatus: 'NONE' },
            data: { status: 'CANCELLED', statusUpdatedAt: now },
          });
          if (claimed.count !== 1) continue;
          await this.prisma.serviceRequestStatusHistory.create({
            data: {
              serviceRequestId: req.id,
              previousStatus: req.status,
              newStatus: 'CANCELLED',
              changedBy: 'system',
            },
          });
          expired++;
          this.notifications
            .notifyServiceRequestExpired(
              req.providerId,
              req.requesterId,
              req.serviceName,
              rule.days
            )
            .catch(() => {});
        } catch (err) {
          this.logger.warn(
            `Vencimiento de la solicitud ${req.id} falló: ${(err as Error).message}`
          );
        }
      }
    }
    return { expired };
  }

  // El cliente O el proveedor pueden disputar una garantía retenida (HELD)
  // cuando no están de acuerdo con cómo terminó — congela la liberación/
  // reembolso automáticos hasta que un admin la resuelva. Solo tiene sentido
  // desde CONTACTED (ya hay precio fijado y trabajo en curso); antes de eso
  // no hay nada que disputar todavía.
  // El prestador declara que terminó el trabajo. Si el cliente ya confirmó,
  // se finaliza; de lo contrario queda pendiente la confirmación bilateral.
  async markServiceRequestDone(id: string, providerId: string) {
    const req = await this.prisma.serviceRequest.findUnique({ where: { id } });
    if (!req) throw new NotFoundException('Solicitud no encontrada');
    if (req.providerId !== providerId)
      throw new ForbiddenException('No tienes permiso');
    const activeStatuses = [
      'CONTACTED',
      'SCHEDULED',
      'PREPARING',
      'ON_THE_WAY',
      'IN_PROGRESS',
      'PAUSED',
      'AWAITING_DELIVERY',
      'COMPLETION_PENDING',
    ];
    if (!activeStatuses.includes(req.status)) {
      throw new BadRequestException(
        'Solo puedes declarar terminado un servicio en curso'
      );
    }
    if (req.escrowStatus === 'PENDING_FUNDS') {
      throw new BadRequestException(
        'El cliente todavía no pagó la garantía: espera a que quede retenida'
      );
    }
    if (req.escrowStatus === 'DISPUTED') {
      throw new BadRequestException(
        'Hay una disputa abierta: soporte la está revisando'
      );
    }
    const declared = await this.declareCompletion(
      id,
      'provider',
      providerId,
      'El prestador declaró que terminó el trabajo'
    );
    if (declared.alreadyBoth) {
      return this.finalizeServiceRequestCompletion(id, providerId);
    }
    if (!declared.declared) return declared.request;
    if (req.requesterId) {
      this.notifications
        .notifyServiceRequestProviderCompleted(
          req.requesterId,
          req.providerName,
          req.serviceName,
          id,
          AUTO_CLOSE_AFTER_MS / 3_600_000
        )
        .catch(() => {});
    }
    if (declared.bothDeclared) {
      return this.finalizeServiceRequestCompletion(id, providerId);
    }
    return declared.request;
  }

  // Cron: finaliza solicitudes con ambas declaraciones o cuyo plazo de revisión
  // venció sin disputa. Un fallo no frena las demás; se reintenta en la próxima corrida.
  async closeUnconfirmedCompletions(now = new Date()) {
    const due = await this.prisma.serviceRequest.findMany({
      where: {
        OR: [
          {
            status: 'COMPLETION_PENDING',
            providerCompletedAt: { not: null },
            requesterCompletedAt: { not: null },
          },
          {
            status: 'COMPLETION_PENDING',
            completionDeadlineAt: { lte: now },
          },
          {
            status: 'CONTACTED',
            providerCompletedAt: {
              lte: new Date(now.getTime() - AUTO_CLOSE_AFTER_MS),
            },
            completionDeadlineAt: null,
          },
        ],
        escrowStatus: { notIn: ['DISPUTED', 'PENDING_FUNDS'] },
      },
      select: {
        id: true,
        providerId: true,
        requesterId: true,
        serviceName: true,
      },
      take: 200,
    });
    let closed = 0;
    for (const req of due) {
      const { id } = req;
      try {
        await this.finalizeServiceRequestCompletion(id, null, { auto: true });
        closed++;
        this.notifications
          .notifyServiceRequestAutoClosed(
            req.providerId,
            req.requesterId,
            req.serviceName
          )
          .catch(() => {});
      } catch (err) {
        this.logger.warn(
          `Cierre automático de la solicitud ${id} falló: ${(err as Error).message}`
        );
      }
    }
    await this.recoverStuckClosures(now).catch((err) =>
      this.logger.warn(`Recuperación de cierres falló: ${err.message}`)
    );
    return { checked: due.length, closed };
  }

  // Cron: garantías que nadie pagó a tiempo. Sin esto la solicitud quedaba
  // esperando para siempre y el proveedor no podía hacer nada.
  // - Garantía inicial sin pagar: la solicitud se cancela (no hay dinero
  //   retenido que devolver).
  // - Aumento de precio aprobado sin pagar: la propuesta caduca y la
  //   solicitud sigue con la garantía original (que sigue retenida).
  // Las que tienen un pago reportado en revisión no se tocan.
  async expireUnpaidGuarantees(now = new Date()) {
    const cutoff = new Date(now.getTime() - GUARANTEE_PAYMENT_WINDOW_MS);
    const inReview = await this.prisma.escrowFundingReport.findMany({
      where: { sourceType: 'SERVICE_REQUEST', status: 'SUBMITTED' },
      select: { sourceId: true },
    });
    const reviewing = new Set(inReview.map((r) => r.sourceId));

    // Aumentos aprobados sin fondos.
    const staleIncreases =
      await this.prisma.serviceRequestPriceChangeProposal.findMany({
        where: {
          status: 'APPROVED_PENDING_FUNDS',
          resolvedAt: { lte: cutoff },
        },
        include: { serviceRequest: true },
        take: 200,
      });
    let increasesExpired = 0;
    for (const p of staleIncreases) {
      const req = p.serviceRequest;
      if (reviewing.has(req.id) || req.escrowStatus !== 'PENDING_FUNDS')
        continue;
      await this.prisma.$transaction([
        this.prisma.serviceRequestPriceChangeProposal.update({
          where: { id: p.id },
          data: { status: 'INVALIDATED' },
        }),
        this.prisma.serviceRequest.update({
          where: { id: req.id },
          data: { escrowStatus: 'HELD' },
        }),
      ]);
      increasesExpired++;
      this.notifications
        .notifyGuaranteeExpired(
          req.providerId,
          req.requesterId,
          req.serviceName,
          'increase'
        )
        .catch(() => {});
    }

    // Garantía inicial sin pagar.
    const stale = await this.prisma.serviceRequest.findMany({
      where: {
        status: 'CONTACTED',
        escrowStatus: 'PENDING_FUNDS',
        OR: [
          { statusUpdatedAt: { lte: cutoff } },
          { statusUpdatedAt: null, createdAt: { lte: cutoff } },
        ],
        priceChangeProposals: { none: { status: 'APPROVED_PENDING_FUNDS' } },
      },
      take: 200,
    });
    let cancelled = 0;
    for (const req of stale) {
      if (reviewing.has(req.id)) continue;
      const changed = await this.prisma.serviceRequest.updateMany({
        where: {
          id: req.id,
          status: 'CONTACTED',
          escrowStatus: 'PENDING_FUNDS',
        },
        data: {
          status: 'CANCELLED',
          statusUpdatedAt: now,
          escrowStatus: 'NONE',
          escrowAmount: null,
        },
      });
      if (changed.count !== 1) continue;
      await this.prisma.serviceRequestStatusHistory.create({
        data: {
          serviceRequestId: req.id,
          previousStatus: 'CONTACTED',
          newStatus: 'CANCELLED',
          changedBy: null,
        },
      });
      cancelled++;
      this.notifications
        .notifyGuaranteeExpired(
          req.providerId,
          req.requesterId,
          req.serviceName,
          'request'
        )
        .catch(() => {});
    }
    return { cancelled, increasesExpired };
  }

  async disputeServiceRequest(id: string, userId: string, reason: string) {
    // El cuerpo llega sin DTO: si no es texto, es un error de validación (400),
    // no un fallo del servidor.
    const trimmed = typeof reason === 'string' ? reason.trim() : '';
    if (trimmed.length < 10) {
      throw new BadRequestException(
        'Explica el problema (mínimo 10 caracteres) para que soporte pueda revisarlo'
      );
    }
    reason = trimmed.slice(0, 1000);
    const req = await this.prisma.serviceRequest.findUnique({ where: { id } });
    if (!req) throw new NotFoundException('Solicitud no encontrada');
    if (req.providerId !== userId && req.requesterId !== userId) {
      throw new ForbiddenException('No tienes permiso');
    }
    if (
      ![
        'CONTACTED',
        'SCHEDULED',
        'PREPARING',
        'ON_THE_WAY',
        'IN_PROGRESS',
        'PAUSED',
        'AWAITING_DELIVERY',
        'COMPLETION_PENDING',
      ].includes(req.status)
    ) {
      throw new BadRequestException(
        'Solo se puede disputar una solicitud aceptada que siga en curso'
      );
    }

    const dispute = await this.escrow.openDispute({
      entityType: 'SERVICE_REQUEST',
      entityId: id,
      raisedById: userId,
      reason,
    });

    this.notifications
      .notifyEscrowDisputeOpened(
        userId === req.requesterId ? req.providerId : req.requesterId!,
        req.serviceName
      )
      .catch(() => {});

    return dispute;
  }

  /**
   * Resuelve la disputa de una solicitud (mueve el dinero vía escrow) y la
   * deja terminada: si algo se liberó al proveedor, CLOSED con la comisión
   * sobre lo liberado (va a su estado de cuenta: la garantía se liberó
   * entera); si todo volvió al cliente, CANCELLED y sin comisión. Sin esto la
   * solicitud quedaba en curso y el cierre automático podía cobrarle comisión
   * al proveedor aunque el cliente hubiera recibido todo de vuelta.
   */
  async resolveServiceRequestDispute(
    adminId: string,
    disputeId: string,
    dto: {
      resolution: 'RELEASE_FULL' | 'REFUND_FULL' | 'SPLIT';
      releaseAmount?: number;
      refundAmount?: number;
      resolutionNote?: string;
    }
  ) {
    const dispute = await this.prisma.escrowDispute.findUnique({
      where: { id: disputeId },
      include: { escrow: true },
    });
    if (!dispute || dispute.escrow.entityType !== 'SERVICE_REQUEST') {
      throw new NotFoundException('Disputa no encontrada');
    }
    const req = await this.prisma.serviceRequest.findUnique({
      where: { id: dispute.escrow.entityId },
    });
    if (!req) throw new NotFoundException('Solicitud no encontrada');

    const resolved = await this.escrow.resolveDispute({
      disputeId,
      resolvedById: adminId,
      resolution: dto.resolution,
      releaseAmount: dto.releaseAmount,
      refundAmount: dto.refundAmount,
      resolutionNote: dto.resolutionNote,
    });

    const released = resolved.releaseAmount ?? 0;
    const newStatus = released > 0 ? 'CLOSED' : 'CANCELLED';
    if (released > 0) {
      const feeConfig = await this.platformFees.resolveFeeConfig(
        'SERVICE_REQUEST',
        req.providerId
      );
      if (feeConfig) {
        const { feeAmount } = this.platformFees.calculateFee(
          released,
          feeConfig
        );
        await this.platformFees.chargeProviderFee(
          'SERVICE_REQUEST',
          req.providerId,
          feeAmount,
          `FEE-SVC-${req.id}`,
          { serviceRequestId: req.id, disputeId, released }
        );
      }
    }
    if (req.status !== 'CLOSED' && req.status !== 'CANCELLED') {
      await this.prisma.serviceRequest.update({
        where: { id: req.id },
        data: { status: newStatus, statusUpdatedAt: new Date() },
      });
      await this.prisma.serviceRequestStatusHistory.create({
        data: {
          serviceRequestId: req.id,
          previousStatus: req.status,
          newStatus,
          changedBy: adminId,
        },
      });
    }
    return { ...resolved, serviceRequestStatus: newStatus };
  }

  // Disputas abiertas de solicitudes de servicio que involucran al usuario
  // (para mostrar el estado en el detalle).
  async getServiceRequestDispute(id: string, userId: string) {
    const req = await this.prisma.serviceRequest.findUnique({ where: { id } });
    if (!req) throw new NotFoundException('Solicitud no encontrada');
    if (req.providerId !== userId && req.requesterId !== userId) {
      throw new ForbiddenException('No tienes permiso');
    }
    return this.prisma.escrowDispute.findFirst({
      where: { escrow: { entityType: 'SERVICE_REQUEST', entityId: id } },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        status: true,
        reason: true,
        raisedByRole: true,
        resolution: true,
        releaseAmount: true,
        refundAmount: true,
        resolutionNote: true,
        createdAt: true,
        resolvedAt: true,
      },
    });
  }

  // ─── Escrow retry (3.3b) ────────────────────────────────────────────────────

  // Reintenta la retención de garantía para una solicitud puntual que quedó en
  // PENDING_FUNDS. No-op si ya no está pendiente (otro reintento la resolvió
  // primero) — hace que llamar esto en paralelo desde el hook y el cron sea seguro.
  //
  // PENDING_FUNDS puede significar dos cosas distintas y hay que desambiguar antes
  // de reintentar: (a) la retención INICIAL nunca se completó (camino de siempre,
  // reintenta con req.escrowAmount = req.price completo), o (b) una propuesta de
  // aumento de precio ya fue APROBADA por el cliente pero no había saldo para el
  // delta (queda en ServiceRequestPriceChangeProposal.status='APPROVED_PENDING_FUNDS'
  // — ver approvePriceChangeProposal). En ese segundo caso solo se reintenta el
  // delta, no el precio total, o se duplicaría la retención ya existente.
  private async retryPendingEscrow(requestId: string): Promise<boolean> {
    // Apagado: no se retiene dinero nuevo; la garantía pendiente vence sola.
    if (!features.protectedPayments()) return false;
    const req = await this.prisma.serviceRequest.findUnique({
      where: { id: requestId },
    });
    if (!req || req.escrowStatus !== 'PENDING_FUNDS' || !req.requesterId) {
      return false;
    }

    const pendingProposal =
      await this.prisma.serviceRequestPriceChangeProposal.findFirst({
        where: {
          serviceRequestId: requestId,
          status: 'APPROVED_PENDING_FUNDS',
        },
        orderBy: { createdAt: 'asc' },
      });

    if (pendingProposal) {
      try {
        await this.escrow.hold({
          entityType: 'SERVICE_REQUEST',
          entityId: req.id,
          payerId: req.requesterId,
          payeeId: req.providerId,
          deltaAmount: pendingProposal.deltaAmount,
          referenceOverride:
            pendingProposal.escrowReference ??
            `ESCROW-HOLD-INCREASE-${pendingProposal.id}`,
        });
      } catch {
        return false;
      }
      await this.prisma.$transaction([
        this.prisma.serviceRequest.update({
          where: { id: req.id },
          data: {
            escrowStatus: 'HELD',
            price: add(req.price!, pendingProposal.deltaAmount),
            escrowAmount: add(
              req.escrowAmount ?? 0,
              pendingProposal.deltaAmount
            ),
          },
        }),
        this.prisma.serviceRequestPriceChangeProposal.update({
          where: { id: pendingProposal.id },
          data: { status: 'APPROVED' },
        }),
      ]);
      this.notifications
        .notifyPriceChangeApproved(
          req.providerId,
          req.clientName,
          req.serviceName,
          toNumber(pendingProposal.deltaAmount)
        )
        .catch(() => {});
      return true;
    }

    if (!isPositive(req.escrowAmount)) return false;
    try {
      await this.escrow.hold({
        entityType: 'SERVICE_REQUEST',
        entityId: req.id,
        payerId: req.requesterId,
        payeeId: req.providerId,
        deltaAmount: req.escrowAmount,
      });
    } catch {
      return false;
    }
    await this.prisma.serviceRequest.update({
      where: { id: req.id },
      data: { escrowStatus: 'HELD', escrowHeldAt: new Date() },
    });
    this.notifications
      .notifyEscrowHeld(
        req.requesterId,
        req.providerName,
        req.serviceName,
        toNumber(req.escrowAmount)
      )
      .catch(() => {});
    return true;
  }

  // Reintento de UNA solicitud: lo usa el pago de garantía por operación
  // (money/escrow-funding), donde el dinero acreditado es para esa solicitud.
  retryPendingEscrowForRequest(requestId: string) {
    return this.retryPendingEscrow(requestId);
  }

  // Llamado fire-and-forget desde WalletsService tras un depósito exitoso.
  // Reintenta las solicitudes pendientes del mismo cliente, más antigua primero,
  // deteniéndose en el primer saldo insuficiente (las siguientes tampoco alcanzarían).
  async retryPendingEscrowsForClient(clientUserId: string) {
    const pending = await this.prisma.serviceRequest.findMany({
      where: { requesterId: clientUserId, escrowStatus: 'PENDING_FUNDS' },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    for (const { id } of pending) {
      const held = await this.retryPendingEscrow(id);
      if (!held) break;
    }
  }

  // Cron de respaldo (por si el hook de depósito falla o el saldo llegó por
  // otra vía, ej. ajuste manual de admin). Reintenta todas las solicitudes
  // pendientes; si sigue sin alcanzar, no reenvía la notificación en cada
  // corrida — solo la primera vez fue vía updateServiceRequest.
  async retryAllPendingEscrows() {
    const pending = await this.prisma.serviceRequest.findMany({
      where: { escrowStatus: 'PENDING_FUNDS' },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    let resolved = 0;
    for (const { id } of pending) {
      if (await this.retryPendingEscrow(id)) resolved++;
    }
    return { checked: pending.length, resolved };
  }

  // ─── Price change proposals ───────────────────────────────────────────────
  // El proveedor propone agregar ítems/aumentar el precio de una solicitud ya
  // en curso (CONTACTED); requiere aprobación explícita del cliente antes de
  // tocar el escrow — nunca se autoaplica. Ver plan en playful-dreaming-bunny.md.

  // Solo el proveedor propietario puede proponer, y solo mientras la solicitud
  // está CONTACTED — antes de eso el precio base sigue negociándose libremente
  // vía updateServiceRequest; después (CLOSED/CANCELLED/REJECTED) ya no aplica.
  async proposePriceChange(
    serviceRequestId: string,
    providerId: string,
    dto: CreatePriceChangeProposalDto
  ) {
    const req = await this.prisma.serviceRequest.findUnique({
      where: { id: serviceRequestId },
    });
    if (!req) throw new NotFoundException('Solicitud no encontrada');
    if (req.providerId !== providerId)
      throw new ForbiddenException('No tienes permiso');
    if (req.status !== 'CONTACTED') {
      throw new BadRequestException(
        'Solo puedes proponer un aumento de precio mientras la solicitud está en curso (contactada)'
      );
    }

    // Con la garantía pendiente de fondos o en disputa no se puede subir el
    // precio: el aumento no quedaría respaldado por el monto retenido.
    if (
      req.escrowStatus === 'PENDING_FUNDS' ||
      req.escrowStatus === 'DISPUTED'
    ) {
      throw new BadRequestException(
        req.escrowStatus === 'DISPUTED'
          ? 'Hay una disputa abierta: no se puede cambiar el precio'
          : 'El cliente aún no fondea la garantía: no se puede cambiar el precio'
      );
    }

    const existingPending =
      await this.prisma.serviceRequestPriceChangeProposal.findFirst({
        where: { serviceRequestId, status: 'PENDING' },
      });
    if (existingPending) {
      throw new BadRequestException(
        'Ya existe una propuesta de aumento pendiente de respuesta del cliente'
      );
    }

    const previousPrice = req.price ?? 0;
    const deltaAmount = sub(dto.proposedPrice, previousPrice);
    if (!isPositive(deltaAmount)) {
      throw new BadRequestException(
        'El precio propuesto debe ser mayor al precio actual'
      );
    }

    const proposal = await this.prisma.serviceRequestPriceChangeProposal.create(
      {
        data: {
          serviceRequestId,
          previousPrice,
          proposedPrice: dto.proposedPrice,
          deltaAmount,
          note: dto.note,
          proposedBy: providerId,
          items: {
            create: dto.items.map((item) => ({
              fields: item.fields ?? {},
              notes: item.notes,
              photos: item.photos ?? [],
              videos: item.videos ?? [],
            })),
          },
        },
        include: { items: true },
      }
    );

    if (req.requesterId) {
      this.notifications
        .notifyPriceChangeProposed(
          req.requesterId,
          req.providerName,
          req.serviceName,
          toNumber(deltaAmount)
        )
        .catch(() => {});
    }

    return proposal;
  }

  // Ambas partes de la solicitud pueden ver el historial completo de propuestas
  // (trazabilidad de quién propuso/aprobó/rechazó y cuándo).
  async listPriceChangeProposals(serviceRequestId: string, userId: string) {
    const req = await this.prisma.serviceRequest.findUnique({
      where: { id: serviceRequestId },
    });
    if (!req) throw new NotFoundException('Solicitud no encontrada');
    if (req.providerId !== userId && req.requesterId !== userId) {
      throw new ForbiddenException('No tienes permiso');
    }
    return this.prisma.serviceRequestPriceChangeProposal.findMany({
      where: { serviceRequestId },
      include: { items: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  // El cliente aprueba: retiene el DELTA en escrow (nunca el precio total, ya
  // se retuvo antes) y, si tiene éxito, migra los ítems propuestos a
  // ServiceRequestItem y actualiza price/escrowAmount juntos — cierra el bug
  // de desincronización de escrow que motivó este feature (ver contexto del plan).
  async approvePriceChangeProposal(proposalId: string, clientUserId: string) {
    const proposal =
      await this.prisma.serviceRequestPriceChangeProposal.findUnique({
        where: { id: proposalId },
        include: { items: true, serviceRequest: true },
      });
    if (!proposal) throw new NotFoundException('Propuesta no encontrada');
    if (proposal.status !== 'PENDING') {
      throw new BadRequestException('Esta propuesta ya fue resuelta');
    }
    const req = proposal.serviceRequest;
    if (req.requesterId !== clientUserId)
      throw new ForbiddenException('No tienes permiso');
    if (req.status !== 'CONTACTED') {
      throw new BadRequestException(
        'La solicitud ya no está en un estado que permita aprobar esta propuesta'
      );
    }

    // El fee de plataforma (si lo paga el cliente) también aplica sobre el
    // delta aprobado, igual que ya aplica sobre el precio inicial en
    // updateServiceRequest — mismo criterio, no se cobra aparte.
    let deltaWithFee = toDecimal(proposal.deltaAmount);
    const feeConfig = await this.platformFees.resolveFeeConfig(
      'SERVICE_REQUEST',
      req.providerId
    );
    if (feeConfig?.payer === 'CLIENT') {
      const { feeAmount } = this.platformFees.calculateFee(
        proposal.deltaAmount,
        feeConfig
      );
      deltaWithFee = add(proposal.deltaAmount, feeAmount);
    }

    // Solo se retiene el delta si la solicitud ya tiene una garantía retenida.
    // Con pago directo (sin garantía) el aumento solo cambia el precio: antes
    // también intentaba retener (y con Pago Protegido apagado, hold() lo
    // rechaza, así que el cliente no podía aprobar ningún aumento).
    const hasHeldEscrow = req.escrowStatus === 'HELD';
    const escrowReference = hasHeldEscrow
      ? `ESCROW-HOLD-INCREASE-${proposal.id}`
      : null;

    if (hasHeldEscrow) {
      try {
        await this.escrow.hold({
          entityType: 'SERVICE_REQUEST',
          entityId: req.id,
          payerId: clientUserId,
          payeeId: req.providerId,
          deltaAmount: deltaWithFee,
          referenceOverride: escrowReference!,
        });
      } catch (err) {
        if (!(err instanceof InsufficientEscrowFundsError)) throw err;

        await this.prisma.$transaction(async (tx) => {
          // Reclamo atómico: doble clic / dos pestañas no resuelven dos veces.
          const claimed = await tx.serviceRequestPriceChangeProposal.updateMany(
            {
              where: { id: proposalId, status: 'PENDING' },
              data: {
                status: 'APPROVED_PENDING_FUNDS',
                deltaAmount: deltaWithFee,
                resolvedBy: clientUserId,
                resolvedAt: new Date(),
                escrowReference,
              },
            }
          );
          if (claimed.count !== 1) {
            throw new BadRequestException('Esta propuesta ya fue resuelta');
          }
          await tx.serviceRequest.update({
            where: { id: req.id },
            data: { escrowStatus: 'PENDING_FUNDS' },
          });
        });

        this.notifications
          .notifyPriceChangeApprovedPendingFunds(
            clientUserId,
            req.providerName,
            req.serviceName,
            toNumber(deltaWithFee)
          )
          .catch(() => {});

        return this.prisma.serviceRequestPriceChangeProposal.findUnique({
          where: { id: proposalId },
          include: { items: true },
        });
      }
    }

    const existingMaxSortOrder = await this.prisma.serviceRequestItem.aggregate(
      {
        where: { serviceRequestId: req.id },
        _max: { sortOrder: true },
      }
    );
    let nextSortOrder = (existingMaxSortOrder._max.sortOrder ?? -1) + 1;

    await this.prisma.$transaction(async (tx) => {
      // Reclamo atómico: sin esto, dos aprobaciones simultáneas duplicaban los
      // ítems de la propuesta y un rechazo concurrente podía pisar la aprobación.
      const claimed = await tx.serviceRequestPriceChangeProposal.updateMany({
        where: { id: proposalId, status: 'PENDING' },
        data: {
          status: 'APPROVED',
          deltaAmount: deltaWithFee,
          resolvedBy: clientUserId,
          resolvedAt: new Date(),
          escrowReference,
        },
      });
      if (claimed.count !== 1) {
        throw new BadRequestException('Esta propuesta ya fue resuelta');
      }
      await tx.serviceRequest.update({
        where: { id: req.id },
        data: {
          price: add(req.price ?? 0, deltaWithFee),
          ...(hasHeldEscrow
            ? { escrowAmount: add(req.escrowAmount ?? 0, deltaWithFee) }
            : {}),
          ...(feeConfig?.payer === 'CLIENT'
            ? {
                platformFeeAmount: add(
                  req.platformFeeAmount ?? 0,
                  sub(deltaWithFee, proposal.deltaAmount)
                ),
              }
            : {}),
        },
      });
      for (const item of proposal.items) {
        await tx.serviceRequestItem.create({
          data: {
            serviceRequestId: req.id,
            fields: item.fields as any,
            notes: item.notes,
            photos: item.photos,
            videos: item.videos,
            sortOrder: nextSortOrder++,
          },
        });
      }
    });

    this.notifications
      .notifyPriceChangeApproved(
        req.providerId,
        req.clientName,
        req.serviceName,
        toNumber(deltaWithFee)
      )
      .catch(() => {});

    return this.prisma.serviceRequestPriceChangeProposal.findUnique({
      where: { id: proposalId },
      include: { items: true },
    });
  }

  // El cliente rechaza: no se toca price/escrow/items, solo queda registrada
  // la propuesta como REJECTED para auditoría.
  async rejectPriceChangeProposal(
    proposalId: string,
    clientUserId: string,
    reason?: string
  ) {
    const proposal =
      await this.prisma.serviceRequestPriceChangeProposal.findUnique({
        where: { id: proposalId },
        include: { serviceRequest: true },
      });
    if (!proposal) throw new NotFoundException('Propuesta no encontrada');
    if (proposal.status !== 'PENDING') {
      throw new BadRequestException('Esta propuesta ya fue resuelta');
    }
    const req = proposal.serviceRequest;
    if (req.requesterId !== clientUserId)
      throw new ForbiddenException('No tienes permiso');

    // Atómico: un rechazo no puede pisar una aprobación que acaba de ocurrir.
    const claimed =
      await this.prisma.serviceRequestPriceChangeProposal.updateMany({
        where: { id: proposalId, status: 'PENDING' },
        data: {
          status: 'REJECTED',
          resolvedBy: clientUserId,
          resolvedAt: new Date(),
          rejectionReason: reason,
        },
      });
    if (claimed.count !== 1) {
      throw new BadRequestException('Esta propuesta ya fue resuelta');
    }
    const updated =
      await this.prisma.serviceRequestPriceChangeProposal.findUniqueOrThrow({
        where: { id: proposalId },
      });

    this.notifications
      .notifyPriceChangeRejected(
        req.providerId,
        req.clientName,
        req.serviceName,
        toNumber(proposal.deltaAmount),
        reason
      )
      .catch(() => {});

    return updated;
  }

  // ─── Admin (solo lectura) ─────────────────────────────────────────────────

  async getServiceRequestsAdmin(
    filters: {
      status?: string;
      providerId?: string;
      requesterId?: string;
      from?: string;
      to?: string;
    },
    page = 1,
    limit = 20
  ) {
    limit = Math.min(100, Math.max(1, limit));
    const skip = (page - 1) * limit;
    const where: Prisma.ServiceRequestWhereInput = {
      ...(filters.status ? { status: filters.status as any } : {}),
      ...(filters.providerId ? { providerId: filters.providerId } : {}),
      ...(filters.requesterId ? { requesterId: filters.requesterId } : {}),
      ...(filters.from || filters.to
        ? {
            createdAt: {
              ...(filters.from ? { gte: new Date(filters.from) } : {}),
              ...(filters.to ? { lte: new Date(filters.to) } : {}),
            },
          }
        : {}),
    };
    const [data, total] = await Promise.all([
      this.prisma.serviceRequest.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: { items: { orderBy: { sortOrder: 'asc' } } },
      }),
      this.prisma.serviceRequest.count({ where }),
    ]);
    return {
      data: await this.withAvatars(data),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getServiceRequestAdminDetail(id: string) {
    const req = await this.prisma.serviceRequest.findUnique({
      where: { id },
      include: {
        items: { orderBy: { sortOrder: 'asc' } },
        statusHistory: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!req) throw new NotFoundException('Solicitud no encontrada');
    const [withAvatar] = await this.withAvatars([req]);
    return withAvatar;
  }

  // ─── Tracking & Metrics ───────────────────────────────────────────────────

  async trackEvent(
    serviceId: string,
    type: ServiceEventType,
    viewerId?: string,
    sessionId?: string
  ) {
    // Verify service exists (silently skip if not)
    const exists = await this.prisma.service.findUnique({
      where: { id: serviceId },
      select: { id: true, userId: true },
    });
    if (!exists) return;
    // No trackear eventos del propio dueño
    if (viewerId && exists.userId === viewerId) return;

    // Deduplicación: solo 1 evento del mismo tipo por ventana de 1h
    // Para usuarios autenticados: deduplicar por viewerId
    // Para anónimos: deduplicar por sessionId (guardado en campo viewerId con prefijo "s:")
    const dedupeKey = viewerId ?? (sessionId ? `s:${sessionId}` : null);
    // Sin usuario ni sesión no hay forma de no contar dos veces: no se registra
    // (antes cada llamada anónima sumaba un evento).
    if (!dedupeKey) return;
    const windowStart = new Date(Date.now() - 60 * 60 * 1000); // 1 hora
    const recent = await this.prisma.serviceEvent.findFirst({
      where: {
        serviceId,
        type,
        viewerId: dedupeKey,
        createdAt: { gte: windowStart },
      },
      select: { id: true },
    });
    if (recent) return; // ya registrado en esta ventana

    await this.prisma.serviceEvent.create({
      data: { serviceId, type, viewerId: dedupeKey ?? null },
    });
  }

  // ─── Opportunity Engine ──────────────────────────────────────────────────
  // Demanda de servicios por categoría: cuántas solicitudes recibió el
  // mercado en los últimos 30 días y a qué precio promedio, para que alguien
  // decida convertirse en proveedor de esa categoría. ServiceRequest no
  // denormaliza categoryId, así que se resuelve vía Service.categoryId antes
  // de agrupar en memoria (no hay categoryId a nivel de ServiceRequest para
  // un groupBy directo).
  async getOpportunities(city?: string) {
    const since = new Date(Date.now() - 30 * 86400_000);

    const [requests, unmetSearches, wantedPosts] = await Promise.all([
      this.prisma.serviceRequest.findMany({
        where: {
          createdAt: { gte: since },
          ...(city ? { city: { equals: city, mode: 'insensitive' } } : {}),
        },
        select: {
          price: true,
          service: {
            select: {
              category: { select: { id: true, name: true, color: true } },
            },
          },
        },
      }),
      this.prisma.unmetSearch.findMany({
        where: {
          createdAt: { gte: since },
          ...(city ? { city: { equals: city, mode: 'insensitive' } } : {}),
        },
        select: { query: true },
        take: 2000,
      }),
      // «Se busca»: lo que compradores publicaron a propósito, la señal más fuerte.
      // `city` se compara con municipio y parroquia, que es lo que guarda cada búsqueda.
      this.prisma.wantedPost.findMany({
        where: {
          createdAt: { gte: since },
          ...(city
            ? {
                OR: [
                  { municipality: { equals: city, mode: 'insensitive' } },
                  { parish: { equals: city, mode: 'insensitive' } },
                ],
              }
            : {}),
        },
        select: { text: true },
        take: 2000,
      }),
    ]);

    const byCategory = new Map<
      string,
      {
        name: string;
        color: string;
        count: number;
        priceSum: MoneyInput;
        priceCount: number;
      }
    >();

    for (const r of requests) {
      const category = r.service.category;
      if (!category) continue;
      const cur = byCategory.get(category.id) ?? {
        name: category.name,
        color: category.color,
        count: 0,
        priceSum: 0,
        priceCount: 0,
      };
      cur.count += 1;
      if (r.price != null) {
        cur.priceSum = add(cur.priceSum, r.price);
        cur.priceCount += 1;
      }
      byCategory.set(category.id, cur);
    }

    const opportunities = Array.from(byCategory.entries())
      .map(([categoryId, v]) => ({
        categoryId,
        categoryName: v.name,
        categoryColor: v.color,
        requestCount: v.count,
        avgPrice:
          v.priceCount > 0 ? toNumber(div(v.priceSum, v.priceCount)) : null,
      }))
      .sort((a, b) => b.requestCount - a.requestCount);

    // Demanda insatisfecha: no se mapea a una ServiceCategory real (el
    // matching texto→categoría no existe todavía) — se muestra tal cual como
    // señal cruda de qué está buscando la gente sin encontrarlo.
    const unmetQueries = groupDemandTerms(unmetSearches.map((s) => s.query));
    const wantedDemand = groupDemandTerms(wantedPosts.map((p) => p.text));

    return {
      data: opportunities,
      unmetQueries,
      wantedDemand,
      city: city ?? null,
      periodDays: 30,
    };
  }

  async getServiceMetrics(id: string, userId: string) {
    await this.assertOwner(id, userId);

    const now = new Date();
    const days7ago = new Date(now.getTime() - 7 * 86400_000);
    const days30ago = new Date(now.getTime() - 30 * 86400_000);
    const days14ago = new Date(now.getTime() - 14 * 86400_000);

    const [
      views,
      profileVisits,
      requests,
      viewsLast7,
      viewsPrev7,
      requestsLast30,
      recentViewEvents,
      lastRequest,
    ] = await Promise.all([
      // Totales históricos
      this.prisma.serviceEvent.count({
        where: { serviceId: id, type: ServiceEventType.VIEW },
      }),
      this.prisma.serviceEvent.count({
        where: { serviceId: id, type: ServiceEventType.PROFILE_VISIT },
      }),
      this.prisma.serviceEvent.count({
        where: { serviceId: id, type: ServiceEventType.REQUEST },
      }),
      // Vistas últimos 7 días vs 7 días anteriores (para tendencia)
      this.prisma.serviceEvent.count({
        where: {
          serviceId: id,
          type: ServiceEventType.VIEW,
          createdAt: { gte: days7ago },
        },
      }),
      this.prisma.serviceEvent.count({
        where: {
          serviceId: id,
          type: ServiceEventType.VIEW,
          createdAt: { gte: days14ago, lt: days7ago },
        },
      }),
      // Solicitudes últimos 30 días
      this.prisma.serviceEvent.count({
        where: {
          serviceId: id,
          type: ServiceEventType.REQUEST,
          createdAt: { gte: days30ago },
        },
      }),
      // Eventos de vista recientes para gráfico por día
      this.prisma.serviceEvent.findMany({
        where: {
          serviceId: id,
          type: ServiceEventType.VIEW,
          createdAt: { gte: days7ago },
        },
        select: { createdAt: true },
        orderBy: { createdAt: 'asc' },
      }),
      // Última solicitud recibida
      this.prisma.serviceRequest.findFirst({
        where: { serviceId: id },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true, clientName: true, modality: true },
      }),
    ]);

    // Gráfico: 7 días con conteo por día
    const viewsByDay: Record<string, number> = {};
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 86400_000);
      viewsByDay[caracasYmd(d)] = 0;
    }
    for (const ev of recentViewEvents) {
      const day = caracasYmd(ev.createdAt);
      if (day in viewsByDay) viewsByDay[day]++;
    }

    // Tendencia de vistas: variación % respecto a los 7 días anteriores
    const viewsTrend =
      viewsPrev7 > 0
        ? Math.round(((viewsLast7 - viewsPrev7) / viewsPrev7) * 100)
        : viewsLast7 > 0
          ? 100
          : 0;

    const conversionRate = views > 0 ? Math.round((requests / views) * 100) : 0;
    // Tasa de interés: visitas al perfil / vistas totales
    const interestRate =
      views > 0 ? Math.round((profileVisits / views) * 100) : 0;
    // Alcance estimado: vistas únicas aproximadas (últimos 7 días)
    const weeklyReach = viewsLast7;

    return {
      views,
      profileVisits,
      requests,
      conversionRate,
      interestRate,
      weeklyReach,
      viewsTrend,
      requestsLast30,
      lastRequest: lastRequest
        ? {
            date: lastRequest.createdAt,
            clientName: lastRequest.clientName,
            modality: lastRequest.modality,
          }
        : null,
      viewsByDay: Object.entries(viewsByDay).map(([date, count]) => ({
        date,
        count,
      })),
    };
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────

  private async assertOwner(id: string, userId: string) {
    const s = await this.prisma.service.findUnique({
      where: { id },
      select: { userId: true, status: true },
    });
    if (!s) throw new NotFoundException('Servicio no encontrado');
    if (s.userId !== userId)
      throw new ForbiddenException(
        'No tienes permiso para modificar este servicio'
      );
    return s;
  }
}
