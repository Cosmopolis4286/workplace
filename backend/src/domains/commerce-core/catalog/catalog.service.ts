import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  CatalogDeliveryType,
  CatalogOrderStatus,
  CommerceSector,
  NotificationType,
  Prisma,
  ProductStatus,
} from '@prisma/client';
import {
  QueryCatalogDto,
  CatalogSortBy,
  CatalogKind,
} from './dto/query-catalog.dto';
import { CreateCatalogOrderDto } from './dto/create-catalog-order.dto';
import { QueryDirectoryDto } from './dto/query-directory.dto';
import { accentVariants } from '../../../common/utils/search-tokens.util';
import {
  buildTrust,
  catalogFreshness,
  COUNTER_SALE_TRUST_DAYS,
  countSaleDays,
} from '../../../common/utils/trust.util';
import { NotificationsService } from '../../engagement/notifications/notifications.service';
import { tagSearchCondition } from '../../../common/utils/tags.util';
import {
  orderForSearch,
  rankByRelevance,
  searchTokens,
} from './catalog-search.util';
import {
  DEFAULT_TIMEZONE,
  isOpenNow,
} from '../../../common/utils/business-hours.util';
import {
  isComparableProduct,
  productMatchKey,
} from '../../../common/utils/product-match.util';
import { buildReorderSuggestions } from './reorder-suggestions.util';
import {
  distanceMeters,
  estimatedMinutes,
  sortByLogistics,
  type LogisticsCandidate,
} from './catalog-logistics.util';
import {
  correctToken,
  synonymsOf,
  wordsOf,
} from '../../../common/utils/search-fuzzy.util';
import { activeAnnouncement } from '../../../common/utils/store-theme.util';
import { gtinVariants } from '../../../common/utils/gtin.util';
import { randomUUID } from 'crypto';
import { EscrowFacade, ESCROW_FACADE } from '../../money/escrow/escrow.facade';
import {
  PlatformFeesFacade,
  PLATFORM_FEES_FACADE,
} from '../../money/platform-fees/platform-fees.facade';
import { InsufficientEscrowFundsError } from '../../money/wallets/wallet.errors';
import { v4 as uuidv4 } from 'uuid';
import { features } from '../../../common/config/features';

import {
  add,
  gt,
  isPositive,
  mul,
  round,
  sub,
  sum,
  toDecimal,
  toNumber,
} from '../../../common/money/money';
import { appConfig } from '../../../config/app-config';
import { planReorder } from './reorder.util';
import {
  countStamps,
  nextRedemptionCycle,
  programFrom,
  progressFrom,
} from './loyalty.util';

// Pedidos sin atender (PENDING/SEEN) que un comprador puede tener abiertos.
export const MAX_OPEN_ORDERS_PER_COMMERCE = 3;
export const MAX_OPEN_ORDERS_TOTAL = 10;

type DeliveryZone = { name: string; fee: number };

/**
 * Entrega del pedido de catálogo según las zonas del comercio.
 * - PICKUP: sin costo; el comercio debe ofrecer retiro (pickupEnabled).
 * - HOME_DELIVERY con zonas definidas: la zona es obligatoria y fija el costo,
 *   gratis si el subtotal llega a freeDeliveryMinimum (> 0).
 * - HOME_DELIVERY sin zonas: como antes, el costo se acuerda por el chat.
 */
export function resolveCatalogDelivery(
  dto: { deliveryType: string; deliveryZone?: string },
  settings: {
    deliveryZones: Prisma.JsonValue;
    pickupEnabled: boolean;
    freeDeliveryMinimum: Prisma.Decimal | number | null;
  } | null,
  subtotal: Prisma.Decimal | number
): { deliveryZone: string | null; deliveryFee: Prisma.Decimal | null } {
  const zones: DeliveryZone[] = Array.isArray(settings?.deliveryZones)
    ? (settings!.deliveryZones as unknown as DeliveryZone[]).filter(
        (z) => z && typeof z.name === 'string' && typeof z.fee === 'number'
      )
    : [];

  if (dto.deliveryType === 'PICKUP') {
    if (settings && settings.pickupEnabled === false) {
      throw new BadRequestException(
        'Este comercio no ofrece retiro en el local: elige una zona de entrega'
      );
    }
    return { deliveryZone: null, deliveryFee: null };
  }
  if (dto.deliveryType !== 'HOME_DELIVERY' || zones.length === 0) {
    return { deliveryZone: null, deliveryFee: null };
  }

  const wanted = dto.deliveryZone?.trim().toLowerCase();
  const zone = zones.find((z) => z.name.trim().toLowerCase() === wanted);
  if (!zone) {
    throw new BadRequestException(
      `Elige una zona de entrega: ${zones.map((z) => z.name).join(', ')}`
    );
  }
  const minimum = new Prisma.Decimal(settings?.freeDeliveryMinimum ?? 0);
  const free = minimum.gt(0) && new Prisma.Decimal(subtotal).gte(minimum);
  return {
    deliveryZone: zone.name,
    deliveryFee: new Prisma.Decimal(free ? 0 : zone.fee).toDecimalPlaces(2),
  };
}

function withoutWhatsapp(links: Prisma.JsonValue | null) {
  if (!links || typeof links !== 'object' || Array.isArray(links)) return links;
  const { whatsapp: _hidden, ...others } = links as Record<string, unknown>;
  return others as Prisma.JsonValue;
}

// Plazo del comprador para confirmar o reportar tras "entregado".
export const CATALOG_AUTO_CLOSE_HOURS = 72;

// Cuántas coincidencias se puntúan por relevancia antes de paginar.
const RELEVANCE_CANDIDATES = 300;
// Tiendas que se ordenan en memoria para la tira «cerca de ti».
const NEARBY_CANDIDATES = 200;

function attachProductRating<
  T extends {
    commerce: {
      user: { reviewsReceived: { rating: number }[]; [k: string]: any };
      [k: string]: any;
    };
    [k: string]: any;
  },
>(product: T) {
  const reviews = product.commerce.user.reviewsReceived;
  const rating = reviews.length
    ? Number(
        (reviews.reduce((s, r) => s + r.rating, 0) / reviews.length).toFixed(2)
      )
    : null;
  const reviewsCount = reviews.length;
  const { reviewsReceived: _, ...userWithoutReviews } = product.commerce.user;
  return {
    ...product,
    commerce: {
      ...product.commerce,
      // true/false según el horario estructurado; null = no tiene horario.
      openNow: isOpenNow(product.commerce.businessHours),
      user: { ...userWithoutReviews, rating, reviewsCount },
    },
  };
}

// Un producto es público solo si está disponible, en venta, la cuenta dueña
// del comercio está activa y la tienda es visible ("Tienda visible al público").
// Al suspender una cuenta u ocultar la tienda deja de verse y de recibir pedidos
// (y vuelve al reactivarla). Una sola regla para la tienda, el perfil, la
// búsqueda y el catálogo: antes una tienda oculta seguía vendiendo por
// /catalog/products y desde la pestaña Catálogo del perfil.
// El dueño (viewerId) sí ve su propia tienda oculta, para previsualizarla.
export function publicProductWhere(viewerId?: string, sector?: CommerceSector) {
  return {
    status: ProductStatus.AVAILABLE,
    forSale: true,
    commerce: {
      user: { isActive: true },
      ...(sector ? { sector } : {}),
      ...(viewerId
        ? { OR: [{ isPublic: true }, { userId: viewerId }] }
        : { isPublic: true }),
    },
  };
}
const PUBLIC_PRODUCT_FILTER = publicProductWhere();

/**
 * Filtro por tipo de compra. "Comida preparada" = producto con tiempo de
 * preparación (lo que los vendedores ya cargan en sus platos); "mercado" = sin él.
 */
function kindWhere(kind?: CatalogKind): Record<string, unknown> {
  if (kind === CatalogKind.PREPARED) return { preparationTime: { not: null } };
  if (kind === CatalogKind.GROCERY) return { preparationTime: null };
  return {};
}

/**
 * Cada palabra debe aparecer en algún campo (nombre, descripción, categoría,
 * comercio o etiquetas), con sus sinónimos ("gaseosa" también encuentra
 * "refresco"). Compartido por la búsqueda y por el puesto patrocinado.
 */
function tokenConditions(tokens: string[]) {
  return tokens.map((token) => ({
    OR: [
      { name: { contains: token, mode: 'insensitive' } },
      { description: { contains: token, mode: 'insensitive' } },
      { category: { name: { contains: token, mode: 'insensitive' } } },
      { commerce: { name: { contains: token, mode: 'insensitive' } } },
      { tags: tagSearchCondition(token) },
      ...synonymsOf(token).flatMap((synonym) => [
        { name: { contains: synonym, mode: 'insensitive' } },
        { category: { name: { contains: synonym, mode: 'insensitive' } } },
        { tags: tagSearchCondition(synonym) },
      ]),
    ],
  }));
}

/**
 * Cómo entrega un negocio, para las tarjetas de la red de comida: reparto de
 * la plataforma, zonas propias (con la tarifa más baja) y/o retiro en el local.
 */
export function deliveryOffer(
  settings: {
    platformDelivery: boolean;
    pickupEnabled: boolean;
    deliveryZones: Prisma.JsonValue;
    avgPrepTime: number;
    avgDeliveryTime: number;
  } | null
) {
  const zones = Array.isArray(settings?.deliveryZones)
    ? (settings!.deliveryZones as unknown as DeliveryZone[]).filter(
        (z) => z && typeof z.fee === 'number'
      )
    : [];
  return {
    mode: !settings
      ? 'NONE'
      : zones.length === 0
        ? 'NONE'
        : settings.platformDelivery
          ? 'PLATFORM'
          : 'OWN',
    fromFee: zones.length ? Math.min(...zones.map((z) => z.fee)) : null,
    pickup: settings?.pickupEnabled ?? true,
    prepMinutes: settings?.avgPrepTime ?? null,
    deliveryMinutes: settings?.avgDeliveryTime ?? null,
  };
}

import {
  DELIVERY_FACADE,
  type DeliveryFacade,
} from '../../operations/delivery/delivery.facade';

@Injectable()
export class CatalogService {
  private readonly logger = new Logger(CatalogService.name);

  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
    @Inject(ESCROW_FACADE) private escrow: EscrowFacade,
    @Inject(PLATFORM_FEES_FACADE) private platformFees: PlatformFeesFacade,
    @Inject(DELIVERY_FACADE) private deliveries: DeliveryFacade
  ) {}

  async getCategories(
    kind?: CatalogKind,
    commerceId?: string,
    viewerId?: string,
    sector?: CommerceSector
  ) {
    // Return distinct category names that have at least 1 AVAILABLE product for sale.
    // Con `commerceId` solo cuenta lo de esa tienda (filtros de /loja/:slug); el
    // dueño que previsualiza su tienda oculta (viewerId) también la ve.
    const productFilter = {
      ...(commerceId
        ? { ...publicProductWhere(viewerId, sector), commerceId }
        : publicProductWhere(undefined, sector)),
      ...kindWhere(kind),
    };
    const categories = await this.prisma.category.findMany({
      where: {
        products: {
          some: productFilter,
        },
      },
      select: {
        id: true,
        name: true,
        color: true,
        _count: {
          select: {
            products: {
              where: productFilter,
            },
          },
        },
      },
      orderBy: { name: 'asc' },
    });

    // Varios comercios pueden tener su propia categoría con el mismo nombre
    // ("Bebidas"); el filtro del catálogo es por nombre, así que se unifican
    // para no mostrar chips duplicados.
    const merged = new Map<
      string,
      { id: string; name: string; color: string; productCount: number }
    >();
    for (const c of categories) {
      const key = c.name.trim().toLowerCase();
      const prev = merged.get(key);
      if (prev) prev.productCount += c._count.products;
      else
        merged.set(key, {
          id: c.id,
          name: c.name,
          color: c.color,
          productCount: c._count.products,
        });
    }

    return { data: [...merged.values()] };
  }

  /** Cuántos productos en venta hay por tipo de compra (para el selector de /s). */
  async getKindCounts() {
    const [prepared, grocery] = await Promise.all([
      this.prisma.product.count({
        where: { ...PUBLIC_PRODUCT_FILTER, ...kindWhere(CatalogKind.PREPARED) },
      }),
      this.prisma.product.count({
        where: { ...PUBLIC_PRODUCT_FILTER, ...kindWhere(CatalogKind.GROCERY) },
      }),
    ]);
    return { data: { prepared, grocery, all: prepared + grocery } };
  }

  /**
   * Cuántos productos en venta hay por ramo del comercio, para el selector de
   * /s. Solo se cuentan ramos con algo para mostrar; `all` es el total.
   */
  async getSectorCounts() {
    const sectors = Object.values(CommerceSector);
    const counts = await Promise.all(
      sectors.map((sector) =>
        this.prisma.product.count({
          where: publicProductWhere(undefined, sector),
        })
      )
    );
    const bySector = Object.fromEntries(
      sectors.map((s, i) => [s, counts[i]])
    ) as Record<CommerceSector, number>;
    return {
      data: {
        ...bySector,
        all: counts.reduce((a, b) => a + b, 0),
      },
    };
  }

  // Top tags reales (por frecuencia) entre productos en venta, opcionalmente
  // filtrados por substring `q` para autocompletado. Se trae solo la columna
  // `tags` y se cuenta en memoria: evita mantener una tabla maestra aparte.
  async getPopularTags(
    q?: string,
    limit = 20
  ): Promise<{ tag: string; count: number }[]> {
    const products = await this.prisma.product.findMany({
      where: PUBLIC_PRODUCT_FILTER,
      select: { tags: true },
    });
    const counts = new Map<string, number>();
    for (const p of products) {
      for (const tag of p.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
    const query = q?.trim().toLowerCase();
    return Array.from(counts.entries())
      .filter(([tag]) => !query || tag.includes(query))
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([tag, count]) => ({ tag, count }));
  }

  async getCommerces(kind?: CatalogKind, sector?: CommerceSector) {
    const productFilter = {
      ...publicProductWhere(undefined, sector),
      ...kindWhere(kind),
    };
    const commerces = await this.prisma.commerce.findMany({
      where: {
        user: { isActive: true },
        products: {
          some: productFilter,
        },
      },
      select: {
        id: true,
        name: true,
        type: true,
        _count: {
          select: {
            products: {
              where: productFilter,
            },
          },
        },
      },
      orderBy: { name: 'asc' },
    });

    return {
      data: commerces.map((c) => ({
        id: c.id,
        name: c.name,
        type: c.type,
        productCount: c._count.products,
      })),
    };
  }

  /**
   * Tiendas cerca del comprador para la tira de Descubrir: abiertas primero y,
   * dentro de cada grupo, la más cercana. La distancia sale de la ubicación que
   * el comprador guardó en su cuenta; sin ella (o sin sesión) no se inventa:
   * `located` es false, `distanceMeters` va en null y el orden cae a lo más
   * reciente. Nunca se devuelven las coordenadas de la tienda, solo la distancia
   * redondeada a 100 m.
   */
  async getNearbyCommerces(
    viewerId: string | undefined,
    kind?: CatalogKind,
    sector?: CommerceSector,
    limitRaw?: number
  ) {
    const limit = Math.min(12, Math.max(1, Math.floor(limitRaw ?? 8) || 8));
    const productFilter = {
      ...publicProductWhere(undefined, sector),
      ...kindWhere(kind),
    };
    const [rows, viewer] = await Promise.all([
      this.prisma.commerce.findMany({
        where: {
          user: { isActive: true },
          products: { some: productFilter },
        },
        take: NEARBY_CANDIDATES,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          name: true,
          slug: true,
          isPublic: true,
          type: true,
          storeLogo: true,
          avgRating: true,
          reviewsCount: true,
          latitude: true,
          longitude: true,
          businessHours: true,
          createdAt: true,
          settings: {
            select: {
              platformDelivery: true,
              pickupEnabled: true,
              deliveryZones: true,
              avgPrepTime: true,
              avgDeliveryTime: true,
            },
          },
          _count: { select: { products: { where: productFilter } } },
        },
      }),
      viewerId
        ? this.prisma.user.findUnique({
            where: { id: viewerId },
            select: { latitude: true, longitude: true },
          })
        : Promise.resolve(null),
    ]);

    const from =
      viewer?.latitude != null && viewer?.longitude != null
        ? { lat: viewer.latitude, lng: viewer.longitude }
        : null;

    const candidates = rows.map((c) => ({
      ...c,
      openNow: isOpenNow(c.businessHours),
      avgPrepTime: c.settings?.avgPrepTime,
      avgDeliveryTime: c.settings?.avgDeliveryTime,
    }));
    const ranked = sortByLogistics(candidates, 'nearest', from).slice(0, limit);

    return {
      located: from !== null,
      data: ranked.map((c) => {
        const meters = distanceMeters(from, c);
        return {
          id: c.id,
          name: c.name,
          slug: c.isPublic ? c.slug : null,
          type: c.type,
          storeLogo: c.storeLogo,
          avgRating: c.avgRating,
          reviewsCount: c.reviewsCount,
          openNow: c.openNow,
          distanceMeters:
            meters === null ? null : Math.round(meters / 100) * 100,
          etaMinutes: estimatedMinutes(c),
          delivery: deliveryOffer(c.settings),
          productCount: c._count.products,
        };
      }),
    };
  }

  // Señales de confianza y frescura del catálogo de varias tiendas a la vez
  // (5 consultas agrupadas, sin importar cuántas tiendas sean).
  private async trustAndFreshness(
    commerces: {
      id: string;
      userId: string;
      user: { phoneVerifiedAt: Date | null; kycStatus: string };
    }[]
  ) {
    const commerceIds = commerces.map((c) => c.id);
    const ownerIds = commerces.map((c) => c.userId);
    const salesSince = new Date(
      Date.now() - COUNTER_SALE_TRUST_DAYS * 86_400_000
    );
    const [orders, services, freshness, counterSales] = await Promise.all([
      this.prisma.catalogOrder.groupBy({
        by: ['commerceId'],
        where: { commerceId: { in: commerceIds }, status: 'CLOSED' },
        _count: { _all: true },
      }),
      this.prisma.serviceRequest.groupBy({
        by: ['providerId'],
        where: { providerId: { in: ownerIds }, status: 'CLOSED' },
        _count: { _all: true },
      }),
      this.prisma.product.groupBy({
        by: ['commerceId'],
        where: { ...PUBLIC_PRODUCT_FILTER, commerceId: { in: commerceIds } },
        _max: { updatedAt: true },
      }),
      this.prisma.counterSale.findMany({
        where: { commerceId: { in: commerceIds }, soldAt: { gte: salesSince } },
        select: { commerceId: true, soldAt: true },
        take: 20_000,
      }),
    ]);
    const saleDatesBy = new Map<string, Date[]>();
    for (const sale of counterSales) {
      const list = saleDatesBy.get(sale.commerceId) ?? [];
      list.push(sale.soldAt);
      saleDatesBy.set(sale.commerceId, list);
    }
    const ordersBy = new Map(orders.map((o) => [o.commerceId, o._count._all]));
    const servicesBy = new Map(
      services.map((r) => [r.providerId, r._count._all])
    );
    const updatedBy = new Map(
      freshness.map((f) => [f.commerceId, f._max.updatedAt])
    );
    return new Map(
      commerces.map((c) => [
        c.id,
        {
          trust: buildTrust({
            phoneVerifiedAt: c.user.phoneVerifiedAt,
            kycStatus: c.user.kycStatus,
            completedOperations:
              (ordersBy.get(c.id) ?? 0) +
              (servicesBy.get(c.userId) ?? 0) +
              countSaleDays(saleDatesBy.get(c.id) ?? []),
          }),
          catalog: catalogFreshness(updatedBy.get(c.id)),
        },
      ])
    );
  }

  // Directorio público de negocios: solo tiendas publicadas (slug, visibles y
  // de una cuenta activa). Devuelve además las localidades con negocios para
  // los filtros. Nada que no se vea ya en /loja/:slug.
  async getDirectory(dto: QueryDirectoryDto) {
    const page = Math.max(1, parseInt(dto.page ?? '1', 10));
    const limit = Math.min(24, Math.max(1, parseInt(dto.limit ?? '12', 10)));
    const base: Prisma.CommerceWhereInput = {
      slug: { not: null },
      isPublic: true,
      user: { isActive: true },
    };
    const and: Prisma.CommerceWhereInput[] = [];
    for (const token of dto.search ? searchTokens(dto.search) : []) {
      const fields: Prisma.CommerceWhereInput[] = [];
      for (const v of accentVariants(token)) {
        const contains = { contains: v, mode: 'insensitive' as const };
        fields.push(
          { name: contains },
          { description: contains },
          { type: contains }
        );
      }
      and.push({ OR: fields });
    }
    if (dto.locality?.trim()) {
      const loc = { equals: dto.locality.trim(), mode: 'insensitive' as const };
      and.push({ OR: [{ city: loc }, { municipality: loc }, { parish: loc }] });
    }
    if (dto.type?.trim()) {
      and.push({ type: { equals: dto.type.trim(), mode: 'insensitive' } });
    }
    if (dto.food === '1') {
      and.push({
        products: {
          some: {
            ...PUBLIC_PRODUCT_FILTER,
            ...kindWhere(CatalogKind.PREPARED),
          },
        },
      });
    }
    const where: Prisma.CommerceWhereInput = and.length
      ? { ...base, AND: and }
      : base;

    const [rows, total, localityGroups] = await Promise.all([
      this.prisma.commerce.findMany({
        where,
        select: {
          id: true,
          name: true,
          slug: true,
          type: true,
          description: true,
          city: true,
          municipality: true,
          parish: true,
          state: true,
          avgRating: true,
          reviewsCount: true,
          storeLogo: true,
          updatedAt: true,
          userId: true,
          businessHours: true,
          settings: {
            select: {
              platformDelivery: true,
              pickupEnabled: true,
              deliveryZones: true,
              avgPrepTime: true,
              avgDeliveryTime: true,
            },
          },
          user: { select: { phoneVerifiedAt: true, kycStatus: true } },
          _count: { select: { products: { where: PUBLIC_PRODUCT_FILTER } } },
        },
        orderBy: [{ reviewsCount: 'desc' }, { updatedAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.commerce.count({ where }),
      this.prisma.commerce.groupBy({
        by: ['city'],
        where: { ...base, city: { not: null } },
        _count: { _all: true },
        orderBy: { _count: { city: 'desc' } },
        take: 12,
      }),
    ]);

    const signals = await this.trustAndFreshness(rows);
    return {
      data: rows.map((c) => ({
        trust: signals.get(c.id)?.trust,
        catalogUpdatedAt: signals.get(c.id)?.catalog.updatedAt ?? null,
        catalogStale: signals.get(c.id)?.catalog.stale ?? false,
        id: c.id,
        name: c.name,
        slug: c.slug as string,
        type: c.type,
        description: c.description ? c.description.slice(0, 160) : null,
        city: c.city,
        municipality: c.municipality,
        parish: c.parish,
        state: c.state,
        avgRating: c.avgRating,
        reviewsCount: c.reviewsCount,
        storeLogo: c.storeLogo,
        productCount: c._count.products,
        updatedAt: c.updatedAt,
        openNow: isOpenNow(c.businessHours),
        delivery: deliveryOffer(c.settings),
      })),
      total,
      page,
      totalPages: Math.ceil(total / limit),
      localities: localityGroups
        .filter((g) => !!g.city)
        .map((g) => ({ name: g.city as string, count: g._count._all })),
    };
  }

  // Lista pública para el sitemap: solo tiendas publicadas (con slug, visibles
  // y de una cuenta activa) y el perfil de sus dueños. Nada que no se vea ya
  // sin sesión en /loja/:slug o /p/:username.
  async getSitemapEntries() {
    const commerces = await this.prisma.commerce.findMany({
      where: {
        slug: { not: null },
        isPublic: true,
        user: { isActive: true },
      },
      select: {
        slug: true,
        updatedAt: true,
        user: { select: { username: true, updatedAt: true } },
      },
      orderBy: { updatedAt: 'desc' },
      take: 5000,
    });
    // Productos con página propia (/loja/:slug/p/:id): solo los que un
    // visitante anónimo puede ver y comprar.
    const products = await this.prisma.product.findMany({
      where: {
        ...PUBLIC_PRODUCT_FILTER,
        commerce: { ...PUBLIC_PRODUCT_FILTER.commerce, slug: { not: null } },
      },
      select: {
        id: true,
        updatedAt: true,
        commerce: { select: { slug: true } },
      },
      orderBy: { updatedAt: 'desc' },
      take: 5000,
    });
    // Servicios publicados (/servicio/:id), solo de cuentas activas.
    const services = await this.prisma.service.findMany({
      where: { status: 'ACTIVE', user: { isActive: true } },
      select: { id: true, updatedAt: true },
      orderBy: { updatedAt: 'desc' },
      take: 5000,
    });
    return {
      services: services.map((x) => ({ id: x.id, updatedAt: x.updatedAt })),
      products: products.map((p) => ({
        id: p.id,
        slug: p.commerce.slug as string,
        updatedAt: p.updatedAt,
      })),
      stores: commerces.map((c) => ({
        slug: c.slug as string,
        updatedAt: c.updatedAt,
      })),
      profiles: commerces
        .filter((c) => !!c.user.username)
        .map((c) => ({
          username: c.user.username as string,
          updatedAt: c.user.updatedAt,
        })),
    };
  }

  /** Día calendario (YYYY-MM-DD) en la zona de los comercios. */
  private storeDay(date = new Date()): string {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: DEFAULT_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  }

  /**
   * Cuenta una visita a la tienda (o a uno de sus productos). Solo suma un
   * contador diario: no guarda quién visitó. No cuenta las visitas del dueño ni
   * de tiendas ocultas, y nunca falla hacia el visitante.
   */
  async recordStoreView(slug: string, productId?: string, viewerId?: string) {
    const commerce = await this.prisma.commerce.findUnique({
      where: { slug: slug.toLowerCase() },
      select: {
        id: true,
        userId: true,
        isPublic: true,
        user: { select: { isActive: true } },
      },
    });
    if (!commerce || !commerce.isPublic || !commerce.user.isActive) return;
    if (viewerId && viewerId === commerce.userId) return;

    if (productId) {
      // El producto debe ser de esta tienda: evita inflar contadores ajenos.
      const product = await this.prisma.product.findFirst({
        where: { id: productId, commerceId: commerce.id },
        select: { id: true },
      });
      if (!product) return;
    }

    const column = productId ? 'productViews' : 'storeViews';
    const day = this.storeDay();
    // Upsert atómico: dos visitas simultáneas no se pisan.
    if (column === 'productViews') {
      await this.prisma.$executeRaw`
        INSERT INTO "store_daily_stats" ("id", "commerceId", "day", "productViews")
        VALUES (${randomUUID()}, ${commerce.id}, ${day}::date, 1)
        ON CONFLICT ("commerceId", "day")
        DO UPDATE SET "productViews" = "store_daily_stats"."productViews" + 1`;
      // Y el contador del propio producto, para el ranking de más vistos.
      await this.prisma.$executeRaw`
        INSERT INTO "product_daily_views" ("id", "productId", "day", "views")
        VALUES (${randomUUID()}, ${productId}, ${day}::date, 1)
        ON CONFLICT ("productId", "day")
        DO UPDATE SET "views" = "product_daily_views"."views" + 1`;
    } else {
      await this.prisma.$executeRaw`
        INSERT INTO "store_daily_stats" ("id", "commerceId", "day", "storeViews")
        VALUES (${randomUUID()}, ${commerce.id}, ${day}::date, 1)
        ON CONFLICT ("commerceId", "day")
        DO UPDATE SET "storeViews" = "store_daily_stats"."storeViews" + 1`;
    }
  }

  /**
   * Cuenta un contacto (toque en WhatsApp, redes o teléfono de la tienda). Solo
   * suma un contador diario, sin datos de quien tocó. Ignora al dueño y las
   * tiendas ocultas, y nunca falla hacia el visitante.
   */
  async recordStoreContact(slug: string, viewerId?: string) {
    const commerce = await this.prisma.commerce.findUnique({
      where: { slug: slug.toLowerCase() },
      select: {
        id: true,
        userId: true,
        isPublic: true,
        user: { select: { isActive: true } },
      },
    });
    if (!commerce || !commerce.isPublic || !commerce.user.isActive) return;
    if (viewerId && viewerId === commerce.userId) return;
    await this.prisma.$executeRaw`
      INSERT INTO "store_daily_stats" ("id", "commerceId", "day", "contactClicks")
      VALUES (${randomUUID()}, ${commerce.id}, ${this.storeDay()}::date, 1)
      ON CONFLICT ("commerceId", "day")
      DO UPDATE SET "contactClicks" = "store_daily_stats"."contactClicks" + 1`;
  }

  /**
   * Visitas, pedidos y rankings de los últimos `days` días de un comercio, con
   * el periodo anterior de igual largo para comparar. Los pedidos cancelados no
   * cuentan: no son ventas.
   */
  async getStoreStats(commerceId: string, days = 30) {
    const span = Math.min(Math.max(Math.floor(days) || 30, 1), 90);
    const dayMs = 24 * 60 * 60 * 1000;
    const today = this.storeDay();
    const dayAt = (ago: number) =>
      this.storeDay(new Date(Date.now() - ago * dayMs));
    // Serie continua: los días sin visitas salen en cero.
    const labels: string[] = [];
    for (let i = span - 1; i >= 0; i--) labels.push(dayAt(i));
    const start = labels[0];
    const prevStart = dayAt(2 * span - 1);
    const startDate = new Date(`${start}T00:00:00Z`);

    const [rows, orderRows, viewed, sold] = await Promise.all([
      this.prisma.storeDailyStat.findMany({
        where: { commerceId, day: { gte: new Date(`${prevStart}T00:00:00Z`) } },
        select: { day: true, storeViews: true, productViews: true },
      }),
      this.prisma.catalogOrder.findMany({
        where: {
          commerceId,
          status: { not: 'CANCELLED' },
          // Un día de margen: se reparte por día de Caracas más abajo.
          createdAt: {
            gte: new Date(new Date(`${prevStart}T00:00:00Z`).getTime() - dayMs),
          },
        },
        select: { createdAt: true },
        take: 20000,
      }),
      this.prisma.productDailyView.groupBy({
        by: ['productId'],
        where: { product: { commerceId }, day: { gte: startDate } },
        _sum: { views: true },
        orderBy: { _sum: { views: 'desc' } },
        take: 5,
      }),
      this.prisma.catalogOrderItem.groupBy({
        by: ['productId'],
        where: {
          order: {
            commerceId,
            status: { not: 'CANCELLED' },
            createdAt: { gte: startDate },
          },
        },
        _sum: { quantity: true },
        orderBy: { _sum: { quantity: 'desc' } },
        take: 5,
      }),
    ]);

    const byDay = new Map(
      rows.map((r) => [r.day.toISOString().slice(0, 10), r] as const)
    );
    const ordersByDay = new Map<string, number>();
    for (const o of orderRows) {
      const d = this.storeDay(o.createdAt);
      ordersByDay.set(d, (ordersByDay.get(d) ?? 0) + 1);
    }
    const series = labels.map((day) => ({
      day,
      storeViews: byDay.get(day)?.storeViews ?? 0,
      productViews: byDay.get(day)?.productViews ?? 0,
      orders: ordersByDay.get(day) ?? 0,
    }));
    const sum = (k: 'storeViews' | 'productViews' | 'orders') =>
      series.reduce((acc, d) => acc + d[k], 0);

    // Periodo anterior: los días entre prevStart y el día antes de `start`.
    const prev = { storeViews: 0, productViews: 0, orders: 0 };
    for (const [day, r] of byDay) {
      if (day >= prevStart && day < start) {
        prev.storeViews += r.storeViews;
        prev.productViews += r.productViews;
      }
    }
    for (const [day, n] of ordersByDay) {
      if (day >= prevStart && day < start) prev.orders += n;
    }

    const totals = {
      storeViews: sum('storeViews'),
      productViews: sum('productViews'),
      orders: sum('orders'),
    };

    // Los rankings muestran nombres actuales; un producto borrado no sale.
    const ids = [
      ...new Set([
        ...viewed.map((v) => v.productId),
        ...sold.map((s) => s.productId),
      ]),
    ];
    const names = new Map(
      (
        await this.prisma.product.findMany({
          where: { id: { in: ids }, commerceId },
          select: { id: true, name: true },
        })
      ).map((p) => [p.id, p.name] as const)
    );
    const rank = (
      list: {
        productId: string;
        _sum: { views?: number | null; quantity?: number | null };
      }[],
      key: 'views' | 'quantity'
    ) =>
      list
        .filter((r) => names.has(r.productId))
        .map((r) => ({
          productId: r.productId,
          name: names.get(r.productId)!,
          count: r._sum[key] ?? 0,
        }));

    return {
      data: {
        days: span,
        today,
        series,
        totals,
        previous: prev,
        // Pedidos por cada 100 visitas a la tienda; sin visitas no hay tasa.
        conversionPct:
          totals.storeViews > 0
            ? Math.round((totals.orders / totals.storeViews) * 1000) / 10
            : null,
        topViewed: rank(viewed, 'views'),
        topSold: rank(sold, 'quantity'),
      },
    };
  }

  async getStoreBySlug(slug: string, currentUserId?: string) {
    const commerce = await this.prisma.commerce.findUnique({
      where: { slug: slug.toLowerCase() },
      select: {
        id: true,
        userId: true,
        name: true,
        type: true,
        address: true,
        phone: true,
        email: true,
        schedule: true,
        businessHours: true,
        slug: true,
        avgRating: true,
        reviewsCount: true,
        country: true,
        state: true,
        city: true,
        description: true,
        isPublic: true,
        socialLinks: true,
        showPublicContact: true,
        // Personalización de la tienda
        brandColor: true,
        announcement: true,
        announcementEndsAt: true,
        catalogLayout: true,
        catalogGrouping: true,
        storeLogo: true,
        storeBanner: true,
        settings: {
          select: {
            avgPrepTime: true,
            avgDeliveryTime: true,
            deliveryFee: true,
            freeDeliveryMinimum: true,
            // Moneda de los precios (USD o VES): la tienda muestra también el
            // equivalente en la otra moneda con la tasa vigente.
            currency: true,
            // Zonas de entrega con costo y si hay retiro en el local.
            deliveryZones: true,
            pickupEnabled: true,
            platformDelivery: true,
          },
        },
        // username: para el enlace "Ver perfil" (/p/:username) de /loja/:slug.
        // Perfil = quién eres, tienda = dónde compras: una sola dirección de
        // perfil por persona.
        user: {
          select: {
            isActive: true,
            phoneVerifiedAt: true,
            kycStatus: true,
            avatar: true,
            coverImage: true,
            username: true,
            // Seguidores del dueño: seguir una tienda es seguir a su dueño
            // (el mismo "Seguir" del perfil).
            _count: { select: { followers: true } },
          },
        },
        _count: {
          select: {
            products: {
              where: publicProductWhere(currentUserId),
            },
          },
        },
      },
    });

    // Mismo criterio de "no encontrado" tanto si el slug no existe como si
    // el dueño la ocultó — evita filtrar a un visitante que una tienda con
    // ese slug existe pero está oculta.
    if (
      !commerce ||
      !commerce.user.isActive ||
      (!commerce.isPublic && commerce.userId !== currentUserId)
    ) {
      throw new NotFoundException('Tienda no encontrada');
    }

    const {
      _count,
      userId,
      user,
      showPublicContact,
      announcement,
      announcementEndsAt,
      ...store
    } = commerce;
    // ¿El visitante ya sigue al dueño? (solo con sesión)
    const isFollowing =
      !!currentUserId &&
      currentUserId !== userId &&
      !!(await this.prisma.follow.findUnique({
        where: {
          followerId_followingId: {
            followerId: currentUserId,
            followingId: userId,
          },
        },
        select: { id: true },
      }));
    // Contacto directo de la tienda: solo si lo permiten el admin (ajuste
    // global store.publicContact) y el propio comercio.
    const platformAllows = await this.isPublicStoreContactAllowed();
    const rest =
      platformAllows && showPublicContact
        ? store
        : {
            ...store,
            phone: null,
            email: null,
            socialLinks: withoutWhatsapp(store.socialLinks),
          };
    const signals = (
      await this.trustAndFreshness([{ id: commerce.id, userId, user }])
    ).get(commerce.id);
    return {
      data: {
        ...rest,
        trust: signals?.trust,
        catalogUpdatedAt: signals?.catalog.updatedAt ?? null,
        catalogStale: signals?.catalog.stale ?? false,
        // El aviso solo sale mientras no haya vencido.
        announcement: activeAnnouncement(announcement, announcementEndsAt),
        user: {
          username: user.username,
          avatar: user.avatar,
          coverImage: user.coverImage,
        },
        followersCount: user._count.followers,
        isFollowing,
        productCount: _count.products,
      },
    };
  }

  async getProducts(dto: QueryCatalogDto, viewerId?: string) {
    let result: Awaited<ReturnType<CatalogService['findProducts']>> & {
      correctedFrom?: string;
      correctedTo?: string;
    } = await this.findProducts(dto, viewerId);

    // Sin resultados por una errata ("hrina"): se busca con la palabra
    // corregida y se avisa, en vez de mostrar una página vacía.
    if (result.total === 0 && dto.search && (dto.page ?? 1) === 1) {
      const corrected = await this.correctSearch(dto.search);
      if (corrected) {
        const retry = await this.findProducts(
          { ...dto, search: corrected },
          viewerId
        );
        if (retry.total > 0) {
          result = {
            ...retry,
            correctedFrom: dto.search,
            correctedTo: corrected,
          };
        }
      }
    }
    const withOffers = await this.withOffers(result, viewerId);
    return this.withSponsored(withOffers, dto, viewerId);
  }

  /**
   * Productos públicos por id, en el mismo orden pedido y con la misma forma
   * que el listado (calificación, ofertas de otras tiendas). Los que ya no
   * son públicos (tienda suspendida u oculta, sin stock a la venta) no salen.
   */
  async findPublicByIds(ids: string[], viewerId?: string) {
    if (!ids.length) return [];
    const rows = await this.prisma.product.findMany({
      where: { ...publicProductWhere(viewerId), id: { in: ids } },
      select: this.productSelect,
    });
    const byId = new Map(rows.map((r) => [r.id, attachProductRating(r)]));
    const ordered = ids
      .map((id) => byId.get(id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p));
    const withOffers = await this.withOffers({ data: ordered }, viewerId);
    return withOffers.data;
  }

  /**
   * Producto patrocinado de la búsqueda: uno solo, solo en la primera página
   * y solo cuando la búsqueda trae texto o categoría (no en el listado
   * general), de una tienda que no esté cerrada. Si hay varios, se rota al
   * azar entre ellos. Va aparte de los resultados y se quita de la lista para
   * no repetirlo. Si algo falla, la búsqueda sigue sin patrocinado.
   */
  private async withSponsored<T extends { data: any[] }>(
    result: T,
    dto: QueryCatalogDto,
    viewerId?: string
  ): Promise<T & { sponsored?: unknown }> {
    const tokens = dto.search ? searchTokens(dto.search) : [];
    if (
      (dto.page ?? 1) !== 1 ||
      (!tokens.length && !dto.categoryName) ||
      dto.parish ||
      dto.city ||
      dto.municipality ||
      dto.state ||
      dto.country
    ) {
      return result;
    }
    try {
      const now = new Date();
      const where: Record<string, unknown> = {
        ...publicProductWhere(viewerId, dto.sector),
        ...kindWhere(dto.kind),
        sponsoredPlacements: {
          some: { startsAt: { lte: now }, endsAt: { gt: now } },
        },
      };
      if (tokens.length) where.AND = tokenConditions(tokens);
      if (dto.categoryName) {
        where.category = {
          name: { equals: dto.categoryName, mode: 'insensitive' },
        };
      }
      if (dto.commerceId) where.commerceId = dto.commerceId;
      if (dto.priceMin !== undefined || dto.priceMax !== undefined) {
        where.price = {
          ...(dto.priceMin !== undefined ? { gte: dto.priceMin } : {}),
          ...(dto.priceMax !== undefined ? { lte: dto.priceMax } : {}),
        };
      }
      const candidates = await this.prisma.product.findMany({
        where,
        select: this.productSelect,
        take: 20,
      });
      const eligible = candidates.filter((p) => {
        const open = isOpenNow(p.commerce.businessHours);
        return dto.openNow ? open === true : open !== false;
      });
      if (!eligible.length) return result;
      const pick = eligible[Math.floor(Math.random() * eligible.length)];
      return {
        ...result,
        data: result.data.filter((p) => p.id !== pick.id),
        sponsored: attachProductRating(pick),
      };
    } catch (err) {
      this.logger.warn(`No se pudo elegir el patrocinado: ${String(err)}`);
      return result;
    }
  }

  private vocabularyCache: { at: number; words: Map<string, number> } | null =
    null;

  /** Palabras de nombres, marcas y categorías públicos (con cuántos las usan). */
  private async searchVocabulary(): Promise<Map<string, number>> {
    const now = Date.now();
    if (this.vocabularyCache && now - this.vocabularyCache.at < 5 * 60_000) {
      return this.vocabularyCache.words;
    }
    const rows = await this.prisma.product.findMany({
      where: PUBLIC_PRODUCT_FILTER,
      select: { name: true, brand: true, category: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
      take: 3000,
    });
    const words = new Map<string, number>();
    for (const r of rows) {
      for (const w of wordsOf(
        `${r.name} ${r.brand ?? ''} ${r.category?.name ?? ''}`
      )) {
        words.set(w, (words.get(w) ?? 0) + 1);
      }
    }
    this.vocabularyCache = { at: now, words };
    return words;
  }

  /** La búsqueda con las palabras mal escritas corregidas, o null si no cambia. */
  private async correctSearch(search: string): Promise<string | null> {
    try {
      const tokens = searchTokens(search);
      if (!tokens.length) return null;
      const vocabulary = await this.searchVocabulary();
      let changed = false;
      const fixed = tokens.map((token) => {
        const better = correctToken(token, vocabulary);
        if (better) changed = true;
        return better ?? token;
      });
      return changed ? fixed.join(' ') : null;
    } catch (err) {
      this.logger.warn(`No se pudo corregir la búsqueda: ${String(err)}`);
      return null;
    }
  }

  /** Ids de los comercios públicos que están abiertos en este momento. */
  private async findOpenCommerceIds(onlyCommerceId?: string) {
    const commerces = await this.prisma.commerce.findMany({
      where: {
        isPublic: true,
        user: { isActive: true },
        businessHours: { not: Prisma.DbNull },
        ...(onlyCommerceId ? { id: onlyCommerceId } : {}),
      },
      select: { id: true, businessHours: true },
      take: 5000,
    });
    const now = new Date();
    return commerces
      .filter((c) => isOpenNow(c.businessHours, now) === true)
      .map((c) => c.id);
  }

  private async findProducts(dto: QueryCatalogDto, viewerId?: string) {
    const {
      search,
      categoryName,
      commerceId,
      kind,
      sector,
      priceMin,
      priceMax,
      page = 1,
      limit = 20,
      sort = CatalogSortBy.RELEVANCE,
      country,
      state,
      city,
      municipality,
      parish,
    } = dto;
    const skip = (page - 1) * limit;

    const where: Record<string, unknown> = {
      ...publicProductWhere(viewerId, sector),
      ...kindWhere(kind),
    };

    // Cada palabra debe aparecer en algún campo (nombre, descripción,
    // categoría, comercio o etiquetas), en cualquier orden: "arepa queso"
    // encuentra "Arepa de queso". Antes se buscaba la frase como un solo texto.
    const tokens = search ? searchTokens(search) : [];
    if (tokens.length) {
      where.AND = tokenConditions(tokens);
    }

    if (categoryName) {
      where.category = { name: { equals: categoryName, mode: 'insensitive' } };
    }

    if (commerceId) {
      where.commerceId = commerceId;
    }

    // Destacados del dueño (franja "Destacados" de la tienda).
    if (dto.featured) {
      where.isFeatured = true;
    }

    // "Abierto ahora": el horario es un JSON, así que se calcula en memoria
    // sobre los comercios con horario y se filtra por esos ids. Una tienda sin
    // horario estructurado no se sabe si está abierta: no entra al filtro.
    if (dto.openNow) {
      const openIds = await this.findOpenCommerceIds(commerceId);
      where.commerceId = { in: openIds };
    }

    if (priceMin !== undefined || priceMax !== undefined) {
      where.price = {
        ...(priceMin !== undefined ? { gte: priceMin } : {}),
        ...(priceMax !== undefined ? { lte: priceMax } : {}),
      };
    }

    if (parish || city || municipality || state || country) {
      return this.getProductsNearMe(
        where,
        { country, state, municipality, city, parish },
        page,
        limit,
        sort
      );
    }

    if (sort === CatalogSortBy.FASTEST || sort === CatalogSortBy.NEAREST) {
      return this.getProductsByLogistics(where, sort, page, limit, viewerId);
    }
    if (tokens.length && sort === CatalogSortBy.RELEVANCE) {
      return this.getProductsByRelevance(where, tokens, page, limit);
    }
    if (sort === CatalogSortBy.RATING_DESC) {
      return this.getProductsSortedByRating(where, page, limit);
    }
    if (sort === CatalogSortBy.BEST_SELLER) {
      return this.getProductsSortedByBestSeller(where, page, limit);
    }

    let orderBy: Record<string, unknown> | Record<string, unknown>[] = {
      name: 'asc',
    };
    // En la vitrina de una tienda sin búsqueda ni orden explícito se respeta el
    // orden que el dueño armó en su menú; en la búsqueda general sigue siendo
    // "novedades".
    const storeDefault =
      !!commerceId && !tokens.length && sort === CatalogSortBy.RELEVANCE;
    if (sort === CatalogSortBy.MANUAL || storeDefault)
      orderBy = [
        { category: { sortOrder: 'asc' } },
        { sortOrder: 'asc' },
        { name: 'asc' },
      ];
    else if (sort === CatalogSortBy.PRICE_ASC) orderBy = { price: 'asc' };
    else if (sort === CatalogSortBy.PRICE_DESC) orderBy = { price: 'desc' };
    else if (sort === CatalogSortBy.NAME) orderBy = { name: 'asc' };
    else orderBy = { createdAt: 'desc' }; // newest (y relevance sin texto)

    const [products, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        select: this.productSelect,
      }),
      this.prisma.product.count({ where }),
    ]);

    return {
      data: products.map(attachProductRating),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * "Más rápido" / "Más cerca": la métrica sale de datos de la tienda (tiempos
   * de preparación/entrega y coordenadas), que no se pueden ordenar en SQL, así
   * que se ordenan hasta RELEVANCE_CANDIDATES coincidencias en memoria. Sin
   * ubicación del comprador, "más cerca" cae a lo más reciente.
   */
  private async getProductsByLogistics(
    where: Record<string, unknown>,
    sort: CatalogSortBy.FASTEST | CatalogSortBy.NEAREST,
    page: number,
    limit: number,
    viewerId?: string
  ) {
    const mode = sort === CatalogSortBy.FASTEST ? 'fastest' : 'nearest';
    const [candidates, total, viewer] = await Promise.all([
      this.prisma.product.findMany({
        where,
        take: RELEVANCE_CANDIDATES,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          createdAt: true,
          commerce: {
            select: {
              businessHours: true,
              latitude: true,
              longitude: true,
              settings: {
                select: { avgPrepTime: true, avgDeliveryTime: true },
              },
            },
          },
        },
      }),
      this.prisma.product.count({ where }),
      mode === 'nearest' && viewerId
        ? this.prisma.user.findUnique({
            where: { id: viewerId },
            select: { latitude: true, longitude: true },
          })
        : Promise.resolve(null),
    ]);

    const from =
      viewer?.latitude != null && viewer?.longitude != null
        ? { lat: viewer.latitude, lng: viewer.longitude }
        : null;

    const items: (LogisticsCandidate & { id: string })[] = candidates.map(
      (c) => ({
        id: c.id,
        createdAt: c.createdAt,
        openNow: isOpenNow(c.commerce?.businessHours),
        avgPrepTime: c.commerce?.settings?.avgPrepTime,
        avgDeliveryTime: c.commerce?.settings?.avgDeliveryTime,
        latitude: c.commerce?.latitude,
        longitude: c.commerce?.longitude,
      })
    );
    const ranked = sortByLogistics(items, mode, from);
    const pageIds = ranked
      .slice((page - 1) * limit, page * limit)
      .map((r) => r.id);

    const full = pageIds.length
      ? await this.prisma.product.findMany({
          where: { id: { in: pageIds } },
          select: this.productSelect,
        })
      : [];
    const byId = new Map(full.map((p) => [p.id, p]));
    const data = pageIds
      .map((id) => byId.get(id))
      .filter((p): p is NonNullable<typeof p> => !!p)
      .map(attachProductRating);

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  /**
   * Relevancia real para una búsqueda con texto: el nombre pesa más que la
   * descripción, empezar una palabra pesa más que contenerla y, a igualdad,
   * gana el más vendido. Se puntúan hasta RELEVANCE_CANDIDATES coincidencias
   * (las más recientes) y se pagina sobre ese orden — suficiente para un
   * catálogo de comercios pequeños sin depender de extensiones de Postgres.
   */
  private async getProductsByRelevance(
    where: Record<string, unknown>,
    tokens: string[],
    page: number,
    limit: number
  ) {
    const [candidates, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        take: RELEVANCE_CANDIDATES,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          name: true,
          description: true,
          tags: true,
          salesCount: true,
          createdAt: true,
          category: { select: { name: true } },
          commerce: {
            select: { id: true, name: true, businessHours: true },
          },
        },
      }),
      this.prisma.product.count({ where }),
    ]);

    const relevant = rankByRelevance(
      candidates.map((c) => ({
        ...c,
        categoryName: c.category?.name,
        commerceName: c.commerce?.name,
        commerceId: c.commerce?.id,
        openNow: isOpenNow(c.commerce?.businessHours),
      })),
      tokens
    );
    // Abiertos primero y sin que una sola tienda ocupe toda la página.
    const ranked = orderForSearch(relevant, limit);
    const pageIds = ranked
      .slice((page - 1) * limit, page * limit)
      .map((r) => r.id);

    const full = pageIds.length
      ? await this.prisma.product.findMany({
          where: { id: { in: pageIds } },
          select: this.productSelect,
        })
      : [];
    const byId = new Map(full.map((p) => [p.id, p]));
    const data = pageIds
      .map((id) => byId.get(id))
      .filter((p): p is NonNullable<typeof p> => !!p)
      .map(attachProductRating);

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  /**
   * Filtra productos por ubicación del comercio con fallback en cascada:
   * ciudad exacta → estado → país. Si la ciudad no arroja resultados,
   * se amplía la búsqueda al siguiente nivel e informa `locationTier`.
   */
  private async getProductsNearMe(
    baseWhere: Record<string, unknown>,
    location: {
      country?: string;
      state?: string;
      municipality?: string;
      city?: string;
      parish?: string;
    },
    page: number,
    limit: number,
    sort: CatalogSortBy
  ) {
    const { country, state, municipality, city, parish } = location;
    const skip = (page - 1) * limit;

    let orderBy: Record<string, unknown> = { createdAt: 'desc' };
    if (sort === CatalogSortBy.PRICE_ASC) orderBy = { price: 'asc' };
    else if (sort === CatalogSortBy.PRICE_DESC) orderBy = { price: 'desc' };
    else if (sort === CatalogSortBy.NAME) orderBy = { name: 'asc' };

    const tiers: {
      tier: 'parish' | 'city' | 'municipality' | 'state' | 'country';
      commerce: Record<string, unknown>;
    }[] = [];
    if (parish)
      tiers.push({
        tier: 'parish',
        commerce: { parish: { equals: parish, mode: 'insensitive' } },
      });
    if (city)
      tiers.push({
        tier: 'city',
        commerce: { city: { equals: city, mode: 'insensitive' } },
      });
    if (municipality)
      tiers.push({
        tier: 'municipality',
        commerce: {
          municipality: { equals: municipality, mode: 'insensitive' },
        },
      });
    if (state)
      tiers.push({
        tier: 'state',
        commerce: { state: { equals: state, mode: 'insensitive' } },
      });
    if (country)
      tiers.push({
        tier: 'country',
        commerce: { country: { equals: country, mode: 'insensitive' } },
      });

    for (const { tier, commerce } of tiers) {
      // La zona se suma al filtro público del comercio (activo y visible);
      // antes lo reemplazaba y los productos de cuentas suspendidas o tiendas
      // ocultas aparecían al buscar por ciudad.
      const where = {
        ...baseWhere,
        commerce: { AND: [baseWhere.commerce ?? {}, commerce] },
      };

      if (sort === CatalogSortBy.RATING_DESC) {
        const result = await this.getProductsSortedByRating(where, page, limit);
        if (result.total > 0) return { ...result, locationTier: tier };
        continue;
      }
      if (sort === CatalogSortBy.BEST_SELLER) {
        const result = await this.getProductsSortedByBestSeller(
          where,
          page,
          limit
        );
        if (result.total > 0) return { ...result, locationTier: tier };
        continue;
      }

      const [products, total] = await Promise.all([
        this.prisma.product.findMany({
          where,
          skip,
          take: limit,
          orderBy,
          select: this.productSelect,
        }),
        this.prisma.product.count({ where }),
      ]);

      if (total > 0) {
        return {
          data: products.map(attachProductRating),
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
          locationTier: tier,
        };
      }
    }

    // Sin resultados en ninguna ubicación: devolver vacío
    return {
      data: [],
      total: 0,
      page,
      limit,
      totalPages: 0,
      locationTier: null,
    };
  }

  private readonly productSelect = {
    id: true,
    name: true,
    description: true,
    price: true,
    compareAtPrice: true,
    image: true,
    preparationTime: true,
    calories: true,
    unit: true,
    brand: true,
    status: true,
    tags: true,
    isBundle: true,
    isFeatured: true,
    // Para mostrar "Nuevo" y "Popular" con datos reales, no inventados.
    createdAt: true,
    salesCount: true,
    category: {
      select: { id: true, name: true, color: true },
    },
    commerce: {
      select: {
        id: true,
        name: true,
        type: true,
        country: true,
        state: true,
        city: true,
        // Contexto de la tienda en cada tarjeta (como iFood/Uber Eats):
        // enlace, horario (para "Abierto ahora") y condiciones de entrega.
        slug: true,
        businessHours: true,
        settings: {
          select: {
            avgPrepTime: true,
            avgDeliveryTime: true,
            freeDeliveryMinimum: true,
            deliveryZones: true,
            pickupEnabled: true,
            platformDelivery: true,
          },
        },
        user: {
          select: {
            username: true,
            reviewsReceived: { select: { rating: true } },
          },
        },
      },
    },
  } as const;

  /**
   * Ordena por calificación promedio cacheada del comercio (Commerce.avgRating,
   * mantenida al día por ProfilesService.recalculateCommerceRating en cada
   * review creada/editada/oculta). ORDER BY nativo en Postgres — antes traía
   * TODO el catálogo matcheante a memoria para ordenar con Array.sort.
   */
  private async getProductsSortedByRating(
    where: Record<string, unknown>,
    page: number,
    limit: number
  ) {
    const skip = (page - 1) * limit;
    const [products, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        skip,
        take: limit,
        orderBy: { commerce: { avgRating: { sort: 'desc', nulls: 'last' } } },
        select: this.productSelect,
      }),
      this.prisma.product.count({ where }),
    ]);

    return {
      data: products.map(attachProductRating),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Ordena por unidades vendidas cacheadas (Product.salesCount, mantenida al
   * día por CatalogService.createOrder). ORDER BY nativo en Postgres.
   */
  private async getProductsSortedByBestSeller(
    where: Record<string, unknown>,
    page: number,
    limit: number
  ) {
    const skip = (page - 1) * limit;
    const [products, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        skip,
        take: limit,
        orderBy: { salesCount: 'desc' },
        select: this.productSelect,
      }),
      this.prisma.product.count({ where }),
    ]);

    return {
      data: products.map(attachProductRating),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  // ─── Mismo producto en otras tiendas ──────────────────────────────────────

  private readonly offerSelect = {
    id: true,
    name: true,
    brand: true,
    gtin: true,
    unit: true,
    price: true,
    image: true,
    preparationTime: true,
    isBundle: true,
    commerce: {
      select: {
        id: true,
        name: true,
        slug: true,
        city: true,
        avgRating: true,
        reviewsCount: true,
        businessHours: true,
        settings: {
          select: {
            avgPrepTime: true,
            avgDeliveryTime: true,
            freeDeliveryMinimum: true,
            deliveryZones: true,
            pickupEnabled: true,
            platformDelivery: true,
          },
        },
      },
    },
  } as const;

  /**
   * Productos de mercado de otras tiendas que podrían ser el mismo (nombre y
   * unidad iguales sin distinguir mayúsculas; la marca se compara después con
   * `productMatchKey`). Una sola consulta para toda una página.
   */
  private async findOfferCandidates(
    products: readonly {
      name: string;
      unit?: string | null;
      brand?: string | null;
      gtin?: string | null;
      preparationTime?: number | null;
      isBundle?: boolean | null;
    }[],
    viewerId?: string
  ) {
    const seen = new Set<string>();
    const ors: Record<string, unknown>[] = [];
    const gtins = new Set<string>();
    for (const p of products) {
      if (!isComparableProduct(p)) continue;
      for (const variant of gtinVariants(p.gtin)) gtins.add(variant);
      const name = p.name.trim();
      const unit = (p.unit ?? 'unidad').trim() || 'unidad';
      const key = `${name.toLowerCase()}|${unit.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      ors.push({
        name: { equals: name, mode: 'insensitive' },
        unit: { equals: unit, mode: 'insensitive' },
      });
    }
    if (gtins.size) ors.push({ gtin: { in: [...gtins] } });
    if (!ors.length) return [];
    return this.prisma.product.findMany({
      where: {
        ...publicProductWhere(viewerId),
        preparationTime: null,
        isBundle: false,
        OR: ors,
      },
      select: this.offerSelect,
      take: 300,
    });
  }

  /** La oferta más barata de cada otra tienda para el mismo producto. */
  private cheapestOffersFor<
    C extends {
      id: string;
      price: unknown;
      name: string;
      brand: string | null;
      gtin?: string | null;
      unit: string | null;
      commerce: { id: string };
    },
  >(
    product: {
      name: string;
      brand?: string | null;
      gtin?: string | null;
      unit?: string | null;
      commerceId: string;
    },
    candidates: readonly C[]
  ): C[] {
    const key = productMatchKey({ ...product, preparationTime: null });
    if (!key) return [];
    const byStore = new Map<string, C>();
    for (const c of candidates) {
      if (c.commerce.id === product.commerceId) continue;
      if (productMatchKey({ ...c, preparationTime: null }) !== key) continue;
      const current = byStore.get(c.commerce.id);
      if (!current || Number(c.price) < Number(current.price)) {
        byStore.set(c.commerce.id, c);
      }
    }
    return [...byStore.values()].sort(
      (a, b) => Number(a.price) - Number(b.price)
    );
  }

  /**
   * Añade a cada producto de mercado de la página `offers: { count, minPrice }`
   * (otras tiendas que lo venden). Si algo falla la búsqueda sigue sin esto.
   */
  private async withOffers<T extends { data: any[] }>(
    result: T,
    viewerId?: string
  ): Promise<T> {
    try {
      const candidates = await this.findOfferCandidates(
        result.data.map((p) => ({ ...p, preparationTime: p.preparationTime })),
        viewerId
      );
      if (!candidates.length) return result;
      const data = result.data.map((p) => {
        const offers = this.cheapestOffersFor(
          {
            name: p.name,
            brand: p.brand,
            gtin: p.gtin,
            unit: p.unit,
            commerceId: p.commerce?.id,
          },
          candidates
        );
        return offers.length
          ? {
              ...p,
              offers: {
                count: offers.length,
                minPrice: Number(offers[0].price),
              },
            }
          : p;
      });
      return { ...result, data };
    } catch (err) {
      this.logger.warn(`No se pudieron calcular las ofertas: ${String(err)}`);
      return result;
    }
  }

  /** Otras tiendas que venden el mismo producto (de la más barata a la más cara). */
  async getProductOffers(productId: string, viewerId?: string) {
    const product = await this.prisma.product.findFirst({
      where: { id: productId, ...publicProductWhere(viewerId) },
      select: {
        name: true,
        brand: true,
        gtin: true,
        unit: true,
        preparationTime: true,
        isBundle: true,
        commerceId: true,
      },
    });
    if (!product) throw new NotFoundException('Producto no encontrado');
    if (!isComparableProduct(product)) return { data: [] };

    const candidates = await this.findOfferCandidates([product], viewerId);
    const offers = this.cheapestOffersFor(product, candidates).slice(0, 20);
    return {
      data: offers.map((o) => ({
        productId: o.id,
        price: Number(o.price),
        unit: o.unit,
        image: o.image,
        commerce: {
          id: o.commerce.id,
          name: o.commerce.name,
          slug: o.commerce.slug,
          city: o.commerce.city,
          rating: o.commerce.avgRating,
          reviewsCount: o.commerce.reviewsCount,
          businessHours: o.commerce.businessHours,
          openNow: isOpenNow(o.commerce.businessHours),
          settings: o.commerce.settings,
        },
      })),
    };
  }

  async getProduct(id: string, viewerId?: string) {
    const product = await this.prisma.product.findFirst({
      where: { id, ...publicProductWhere(viewerId) },
      select: {
        id: true,
        name: true,
        description: true,
        price: true,
        compareAtPrice: true,
        image: true,
        preparationTime: true,
        calories: true,
        unit: true,
        status: true,
        ingredients: true,
        allergens: true,
        isBundle: true,
        bundleItems: {
          select: {
            quantity: true,
            componentProduct: {
              select: { id: true, name: true, price: true, image: true },
            },
          },
        },
        category: { select: { id: true, name: true, color: true } },
        commerce: {
          select: {
            id: true,
            name: true,
            slug: true,
            type: true,
            address: true,
            phone: true,
            // Color de marca: la página del producto usa el de su tienda.
            brandColor: true,
            settings: { select: { currency: true } },
            user: {
              select: {
                username: true,
                reviewsReceived: { select: { rating: true } },
              },
            },
          },
        },
      },
    });

    if (!product) throw new NotFoundException('Producto no encontrado');
    return { data: attachProductRating(product) };
  }

  /**
   * Pedir no exige KYC (no mueve dinero), así que se limita cuántos pedidos
   * sin atender puede tener abierto un comprador: evita que una cuenta nueva
   * inunde a un comercio de pedidos falsos. "Sin atender" = PENDING/SEEN (el
   * comercio todavía no contactó al cliente).
   */
  private async assertOpenOrderLimits(requesterId: string, commerceId: string) {
    const open = { in: [CatalogOrderStatus.PENDING, CatalogOrderStatus.SEEN] };
    const [atCommerce, total] = await Promise.all([
      this.prisma.catalogOrder.count({
        where: { requesterId, commerceId, status: open },
      }),
      this.prisma.catalogOrder.count({ where: { requesterId, status: open } }),
    ]);
    if (atCommerce >= MAX_OPEN_ORDERS_PER_COMMERCE) {
      throw new BadRequestException(
        `Ya tienes ${atCommerce} pedidos esperando respuesta de este comercio. Espera a que te atienda o cancela alguno.`
      );
    }
    if (total >= MAX_OPEN_ORDERS_TOTAL) {
      throw new BadRequestException(
        `Tienes ${total} pedidos esperando respuesta. Espera a que te atiendan o cancela alguno antes de pedir más.`
      );
    }
  }

  /**
   * El comercio dejó de atender a este comprador. El mensaje es genérico a
   * propósito: no revela quién bloqueó ni por qué (evita represalias).
   */
  private async assertBuyerNotBlocked(requesterId: string, commerceId: string) {
    const block = await this.prisma.catalogBuyerBlock.findUnique({
      where: { commerceId_userId: { commerceId, userId: requesterId } },
      select: { id: true },
    });
    if (block) {
      throw new ForbiddenException(
        'Este comercio no puede recibir pedidos tuyos por ahora.'
      );
    }
  }

  /** El comercio bloquea al comprador de uno de sus pedidos (idempotente). */
  async blockBuyerFromOrder(
    orderId: string,
    commerceId: string,
    reason?: string
  ) {
    const order = await this.prisma.catalogOrder.findUnique({
      where: { id: orderId },
      select: { commerceId: true, requesterId: true },
    });
    if (!order) throw new NotFoundException('Pedido no encontrado');
    if (order.commerceId !== commerceId) throw new ForbiddenException();
    if (!order.requesterId) {
      throw new BadRequestException(
        'Este pedido no tiene una cuenta asociada que bloquear'
      );
    }
    const cleanReason = reason?.trim().slice(0, 200) || null;
    await this.prisma.catalogBuyerBlock.upsert({
      where: {
        commerceId_userId: { commerceId, userId: order.requesterId },
      },
      create: { commerceId, userId: order.requesterId, reason: cleanReason },
      update: {},
    });
    return { blocked: true };
  }

  async unblockBuyer(commerceId: string, userId: string) {
    await this.prisma.catalogBuyerBlock.deleteMany({
      where: { commerceId, userId },
    });
    return { blocked: false };
  }

  async listBlockedBuyers(commerceId: string) {
    const rows = await this.prisma.catalogBuyerBlock.findMany({
      where: { commerceId },
      orderBy: { createdAt: 'desc' },
      select: {
        userId: true,
        reason: true,
        createdAt: true,
        user: { select: { username: true, firstName: true, lastName: true } },
      },
    });
    return { data: rows };
  }

  async createOrder(dto: CreateCatalogOrderDto, requesterId: string) {
    await this.assertBuyerNotBlocked(requesterId, dto.commerceId);
    await this.assertOpenOrderLimits(requesterId, dto.commerceId);
    // productName/commerceName/unitPrice se derivan siempre del producto
    // real, nunca del body: el cliente no debe poder falsificar a qué
    // comercio llega el pedido ni el monto que ve el comercio en la
    // notificación.
    const productIds = dto.items.map((i) => i.productId);
    const products = await this.prisma.product.findMany({
      where: { id: { in: productIds } },
      select: {
        id: true,
        name: true,
        price: true,
        status: true,
        forSale: true,
        isBundle: true,
        commerceId: true,
        commerce: {
          select: {
            name: true,
            isPublic: true,
            user: { select: { isActive: true } },
          },
        },
        bundleItems: { select: { componentProductId: true, quantity: true } },
        recipeItems: {
          select: { ingredientProductId: true, quantity: true },
        },
      },
    });
    const byId = new Map(products.map((p) => [p.id, p]));

    // minStock de los componentes reales a descontar (no de los items del pedido,
    // que pueden ser bundles): necesario para recalcular status tras el decrement.
    const componentIds = new Set<string>();
    for (const item of dto.items) {
      const product = byId.get(item.productId);
      if (product?.isBundle) {
        for (const c of product.bundleItems)
          componentIds.add(c.componentProductId);
      } else if (product?.recipeItems.length) {
        for (const r of product.recipeItems)
          componentIds.add(r.ingredientProductId);
      } else if (product) {
        componentIds.add(item.productId);
      }
    }
    const componentMinStocks = await this.prisma.product.findMany({
      where: { id: { in: [...componentIds] } },
      select: { id: true, minStock: true, name: true },
    });
    const minStockById = new Map(componentMinStocks.map((p) => [p.id, p]));

    for (const item of dto.items) {
      const product = byId.get(item.productId);
      if (
        !product ||
        !product.forSale ||
        product.status !== ProductStatus.AVAILABLE ||
        !product.commerce.user.isActive ||
        product.commerce.isPublic === false
      ) {
        // productId (el mismo que envió el cliente): con varios productos en el
        // pedido, la pantalla puede quitar justo el que ya no se vende.
        throw new NotFoundException({
          message: 'Producto no disponible',
          errorCode: 'PRODUCT_UNAVAILABLE',
          productId: item.productId,
        });
      }
      if (product.commerceId !== dto.commerceId) {
        throw new BadRequestException(
          'El producto no pertenece a este comercio'
        );
      }
    }

    // Resuelve cada item a las líneas de stock que realmente hay que
    // descontar: un producto normal descuenta de sí mismo; un pack
    // (isBundle) descuenta de sus componentes, multiplicando por la
    // cantidad pedida del pack.
    const stockDeductions = new Map<string, number>();
    for (const item of dto.items) {
      const product = byId.get(item.productId)!;
      if (product.isBundle) {
        for (const component of product.bundleItems) {
          const needed = component.quantity * item.quantity;
          stockDeductions.set(
            component.componentProductId,
            (stockDeductions.get(component.componentProductId) ?? 0) + needed
          );
        }
      } else if (product.recipeItems.length) {
        // Plato con receta: consume sus insumos, no su propio stock.
        for (const r of product.recipeItems) {
          stockDeductions.set(
            r.ingredientProductId,
            (stockDeductions.get(r.ingredientProductId) ?? 0) +
              r.quantity * item.quantity
          );
        }
      } else {
        stockDeductions.set(
          item.productId,
          (stockDeductions.get(item.productId) ?? 0) + item.quantity
        );
      }
    }

    const commerceName = products[0].commerce.name;
    const totalEstimate = sum(
      dto.items.map((item) =>
        round(mul(byId.get(item.productId)!.price, item.quantity))
      )
    );

    // Pago Protegido (escrow) — solo si el comercio lo activó en Settings
    // (CommerceSettings.requiresEscrowForCatalogOrders). A diferencia de
    // ServiceRequest (donde el precio se fija después y puede quedar
    // PENDING_FUNDS con reintento), acá el monto ya se conoce al crear el
    // pedido: se retiene ANTES de tocar stock, y si no hay saldo el pedido
    // simplemente no se crea — no tiene sentido un pedido de catálogo sin
    // garantizar el pago primero, a diferencia de una negociación de servicio.
    const commerce = await this.prisma.commerce.findUnique({
      where: { id: dto.commerceId },
      select: {
        userId: true,
        settings: {
          select: {
            requiresEscrowForCatalogOrders: true,
            deliveryZones: true,
            pickupEnabled: true,
            platformDelivery: true,
            freeDeliveryMinimum: true,
            loyaltyEnabled: true,
            loyaltyStampsRequired: true,
            loyaltyReward: true,
          },
        },
      },
    });
    const loyaltyProgram = dto.redeemLoyalty
      ? programFrom(commerce?.settings ?? null)
      : null;
    if (dto.redeemLoyalty && (!requesterId || !loyaltyProgram)) {
      throw new BadRequestException(
        'Esta tienda no tiene tarjeta de sellos para canjear'
      );
    }
    const { deliveryZone, deliveryFee } = resolveCatalogDelivery(
      dto,
      commerce?.settings ?? null,
      totalEstimate
    );
    // Con el Pago Protegido apagado el pedido sigue sin garantía (pago directo
    // al comercio), aunque el comercio la tenga configurada.
    const requiresEscrow =
      features.protectedPayments() &&
      (commerce?.settings?.requiresEscrowForCatalogOrders ?? false);
    if (requiresEscrow && !requesterId) {
      throw new BadRequestException(
        'Este comercio requiere pago protegido; debes estar autenticado con una billetera para completar el pedido.'
      );
    }

    // El id se genera acá (en vez de dejar que Prisma lo asigne en el
    // create) para poder retener el escrow ANTES de tocar stock, usando ya
    // el id real como Escrow.entityId — evita cualquier id provisorio que
    // después haya que re-vincular.
    const orderId = uuidv4();

    let escrowAmount: Prisma.Decimal | null = null;
    let platformFeeRate: number | null = null;
    let platformFeeAmount: number | null = null;
    if (requiresEscrow && commerce) {
      const feeConfig = await this.platformFees.resolveFeeConfig(
        'CATALOG_ORDER',
        commerce.userId
      );
      escrowAmount = totalEstimate;
      if (feeConfig?.payer === 'CLIENT') {
        const { feeAmount } = this.platformFees.calculateFee(
          totalEstimate,
          feeConfig
        );
        escrowAmount = add(totalEstimate, feeAmount);
        platformFeeRate = feeConfig.rate;
        platformFeeAmount = feeAmount;
      }
      try {
        await this.escrow.hold({
          entityType: 'CATALOG_ORDER',
          entityId: orderId,
          payerId: requesterId,
          payeeId: commerce.userId,
          deltaAmount: escrowAmount,
        });
      } catch (err) {
        if (err instanceof InsufficientEscrowFundsError) {
          throw new BadRequestException(
            'No tienes saldo suficiente en tu billetera para este pedido con pago protegido.'
          );
        }
        throw err;
      }
    }

    const lowStockAlerts: { name: string; stock: number }[] = [];

    let order;
    try {
      order = await this.prisma.$transaction(async (tx) => {
        // Descuenta stock de todos los componentes de forma atómica. Un
        // updateMany condicionado a stock >= needed es la forma de hacer un
        // "decrement con guard" en Postgres sin SELECT ... FOR UPDATE
        // explícito: si count queda en 0, alguien más se adelantó o no
        // alcanza — se aborta la transacción completa (rollback de todo lo
        // ya descontado en este mismo loop).
        for (const [componentId, needed] of stockDeductions) {
          const result = await tx.product.updateMany({
            where: { id: componentId, stock: { gte: needed } },
            data: { stock: { decrement: needed } },
          });
          if (result.count === 0) {
            throw new BadRequestException(
              'Stock insuficiente para completar el pedido'
            );
          }

          // Recalcula status igual que el ajuste manual (menu.service.ts updateStock):
          // sin esto el producto puede quedar en stock 0 mostrándose como AVAILABLE.
          const updated = await tx.product.findUnique({
            where: { id: componentId },
            select: { stock: true },
          });
          const meta = minStockById.get(componentId);
          if (updated && meta) {
            const newStatus =
              updated.stock === 0
                ? ProductStatus.OUT_OF_STOCK
                : updated.stock <= meta.minStock
                  ? ProductStatus.LOW_STOCK
                  : ProductStatus.AVAILABLE;
            await tx.product.update({
              where: { id: componentId },
              data: { status: newStatus },
            });
            if (newStatus !== ProductStatus.AVAILABLE) {
              lowStockAlerts.push({ name: meta.name, stock: updated.stock });
            }
          }
        }

        // Premio de la tarjeta de sellos: se revisa dentro de la transacción (si
        // falla, el pedido no se crea y la garantía se devuelve) y el índice
        // único (persona, tienda, ciclo) impide canjearlo dos veces a la vez.
        let loyaltyNote: string | null = null;
        if (loyaltyProgram && requesterId) {
          const stamps = await countStamps(tx, requesterId, dto.commerceId);
          if (!progressFrom(stamps, loyaltyProgram.required).canRedeem) {
            throw new BadRequestException(
              'Todavía no completas tu tarjeta de sellos'
            );
          }
          loyaltyNote = `🎁 Premio de la tarjeta de sellos: ${loyaltyProgram.reward}`;
        }

        const created = await tx.catalogOrder.create({
          data: {
            id: orderId,
            commerceId: dto.commerceId,
            commerceName,
            deliveryType: dto.deliveryType,
            address: dto.address,
            city: dto.city,
            buyerName: dto.buyerName,
            buyerPhone: dto.buyerPhone,
            buyerEmail: dto.buyerEmail,
            notes: [dto.notes, loyaltyNote].filter(Boolean).join('\n') || null,
            totalEstimate,
            deliveryZone,
            deliveryFee,
            pickupWindow:
              dto.deliveryType === CatalogDeliveryType.PICKUP
                ? (dto.pickupWindow ?? null)
                : null,
            requesterId,
            ...(requiresEscrow
              ? {
                  escrowStatus: 'HELD' as const,
                  escrowAmount,
                  platformFeeRate,
                  platformFeeAmount,
                }
              : {}),
            items: {
              create: dto.items.map((item) => {
                const product = byId.get(item.productId)!;
                return {
                  productId: item.productId,
                  productName: product.name,
                  unitPrice: product.price,
                  quantity: item.quantity,
                  isBundle: product.isBundle,
                };
              }),
            },
          },
          include: { items: true },
        });

        if (loyaltyProgram && requesterId) {
          try {
            await tx.loyaltyRedemption.create({
              data: {
                userId: requesterId,
                commerceId: dto.commerceId,
                orderId,
                reward: loyaltyProgram.reward,
                cycle: await nextRedemptionCycle(
                  tx,
                  requesterId,
                  dto.commerceId
                ),
              },
            });
          } catch (e) {
            if ((e as { code?: string }).code === 'P2002') {
              throw new BadRequestException(
                'Ya estás canjeando tu premio en otro pedido'
              );
            }
            throw e;
          }
        }

        // Cache desnormalizado para "más vendidos" (ver getProductsSortedByBestSeller).
        for (const item of dto.items) {
          await tx.product.updateMany({
            where: { id: item.productId },
            data: { salesCount: { increment: item.quantity } },
          });
        }

        return created;
      });
    } catch (err) {
      // El escrow ya se retuvo ANTES de esta transacción (para no descontar
      // stock sin garantía de pago) — si la transacción de stock/creación
      // falla por cualquier motivo (ej. otro comprador se adelantó y agotó
      // el stock entre el hold y acá), hay que devolver el dinero: el
      // comprador no debe quedar con una garantía retenida por un pedido
      // que nunca se creó.
      if (requiresEscrow && commerce) {
        await this.escrow
          .refund({
            entityType: 'CATALOG_ORDER',
            entityId: orderId,
            payerId: requesterId,
            amount: escrowAmount!,
          })
          .catch(() => {});
      }
      throw err;
    }

    // Notificar al comercio (fire-and-forget)
    const summary =
      order.items.length === 1
        ? order.items[0].productName
        : `${order.items.length} productos`;
    this.notifications
      .notifyNewCatalogOrder(
        order.commerceId,
        order.buyerName,
        summary,
        order.items.reduce((sum, i) => sum + i.quantity, 0),
        order.totalEstimate == null ? undefined : toNumber(order.totalEstimate)
      )
      .catch(() => {});
    for (const alert of lowStockAlerts) {
      this.notifications
        .notifyLowStock(order.commerceId, alert.name, alert.stock)
        .catch(() => {});
    }
    return { data: order };
  }

  private async isPublicStoreContactAllowed() {
    const row = await this.prisma.platformSetting.findUnique({
      where: { key: 'store.publicContact' },
    });
    return row ? row.value !== false : true;
  }

  async getOrdersForCommerce(
    commerceId: string,
    query?: { status?: string; page?: number; limit?: number }
  ) {
    const page = Math.max(1, query?.page ?? 1);
    const limit = Math.min(100, query?.limit ?? 50);
    const skip = (page - 1) * limit;

    const where: any = { commerceId };
    if (query?.status) where.status = query.status;

    const [orders, total] = await Promise.all([
      this.prisma.catalogOrder.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        include: { delivery: { select: { id: true, status: true } } },
      }),
      this.prisma.catalogOrder.count({ where }),
    ]);
    // La conversación con el comprador va por el chat del pedido: el comercio
    // no recibe su teléfono ni su correo. La dirección sí (la necesita para
    // entregar).
    return {
      data: orders.map((o) => ({
        ...o,
        buyerPhone: null,
        buyerEmail: null,
        contactHidden: true,
      })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  // Pedidos enviados por el comprador (vista del lado cliente, no del comercio)
  async getOrdersSentByRequester(
    requesterId: string,
    query?: { status?: string; page?: number; limit?: number }
  ) {
    const page = Math.max(1, query?.page ?? 1);
    const limit = Math.min(100, query?.limit ?? 50);
    const skip = (page - 1) * limit;

    const where: any = { requesterId };
    if (query?.status) where.status = query.status;

    const [orders, total] = await Promise.all([
      this.prisma.catalogOrder.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        include: { delivery: { select: { id: true, status: true } } },
      }),
      this.prisma.catalogOrder.count({ where }),
    ]);
    return {
      data: orders,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Tarjetas «Volver a pedir» de Descubrir: una por tienda donde el comprador ya
   * pidió, con lo del último pedido y el estado actual de la tienda. Para
   * repetir el pedido se usa `getReorder`, que revalida precio y disponibilidad.
   */
  async getReorderSuggestions(userId: string) {
    const orders = await this.prisma.catalogOrder.findMany({
      where: { requesterId: userId },
      orderBy: { createdAt: 'desc' },
      take: 60,
      select: {
        id: true,
        commerceId: true,
        createdAt: true,
        status: true,
        items: { select: { productName: true, quantity: true } },
      },
    });
    const picks = buildReorderSuggestions(orders);
    if (!picks.length) return { data: [] };

    const stores = await this.prisma.commerce.findMany({
      where: {
        id: { in: picks.map((p) => p.commerceId) },
        user: { isActive: true },
      },
      select: {
        id: true,
        name: true,
        slug: true,
        isPublic: true,
        storeLogo: true,
        businessHours: true,
      },
    });
    const byId = new Map(stores.map((s) => [s.id, s]));
    return {
      data: picks.flatMap((p) => {
        const s = byId.get(p.commerceId);
        // Tienda borrada o suspendida: no se ofrece repetir un pedido allí.
        if (!s) return [];
        return [
          {
            ...p,
            commerceName: s.name,
            slug: s.isPublic ? s.slug : null,
            storeLogo: s.storeLogo,
            openNow: isOpenNow(s.businessHours),
          },
        ];
      }),
    };
  }

  /**
   * «Pedir de nuevo»: los productos de un pedido anterior del comprador, tal
   * como están hoy (precio actual, solo lo que se sigue vendiendo). Solo el
   * comprador puede pedirlo; el pedido viejo no se modifica.
   */
  async getReorder(orderId: string, userId: string) {
    const order = await this.prisma.catalogOrder.findFirst({
      where: { id: orderId, requesterId: userId },
      select: {
        commerceId: true,
        commerceName: true,
        items: {
          select: {
            productId: true,
            productName: true,
            unitPrice: true,
            quantity: true,
          },
        },
      },
    });
    if (!order) throw new NotFoundException('Pedido no encontrado');
    const products = await this.findPublicByIds(
      order.items.map((i) => i.productId),
      userId
    );
    return {
      commerceId: order.commerceId,
      commerceName: order.commerceName,
      ...planReorder(order.items, products),
    };
  }

  /**
   * «Pedir de nuevo» de un pedido de comida (el que el comercio registró a
   * nombre de la persona, enlazado por correo verificado): lo mismo que
   * `getReorder`, para llenar el carrito con el precio y la disponibilidad de
   * hoy. Sin correo verificado nadie puede leer pedidos ajenos.
   */
  async getReorderFromFoodOrder(
    orderId: string,
    user: { id: string; email: string; emailVerified?: boolean }
  ) {
    if (!user.emailVerified)
      throw new NotFoundException('Pedido no encontrado');
    const order = await this.prisma.order.findFirst({
      where: {
        id: orderId,
        customerEmail: { equals: user.email, mode: 'insensitive' },
      },
      select: {
        commerce: { select: { id: true, name: true } },
        items: {
          select: {
            productId: true,
            productName: true,
            unitPrice: true,
            quantity: true,
          },
        },
      },
    });
    if (!order) throw new NotFoundException('Pedido no encontrado');
    // Una línea sin producto (borrado o cobro suelto) no se puede repetir.
    const linked = order.items.filter(
      (i): i is typeof i & { productId: string } => !!i.productId
    );
    const orphans = order.items
      .filter((i) => !i.productId)
      .map((i) => i.productName);
    const products = await this.findPublicByIds(
      linked.map((i) => i.productId),
      user.id
    );
    const plan = planReorder(linked, products);
    return {
      commerceId: order.commerce.id,
      commerceName: order.commerce.name,
      ...plan,
      unavailable: [...plan.unavailable, ...orphans],
    };
  }

  private static readonly CATALOG_ORDER_TERMINAL_STATUSES = [
    'CLOSED',
    'CANCELLED',
  ];

  async updateOrderStatus(
    id: string,
    commerceId: string,
    status: CatalogOrderStatus
  ) {
    const order = await this.prisma.catalogOrder.findUnique({ where: { id } });
    if (!order) throw new NotFoundException('Pedido no encontrado');
    if (order.commerceId !== commerceId) throw new ForbiddenException();
    if (CatalogService.CATALOG_ORDER_TERMINAL_STATUSES.includes(order.status)) {
      throw new ForbiddenException(
        `No puedes cambiar el estado de un pedido ${order.status}`
      );
    }
    // CLOSED es exclusivo del comprador vía confirmOrderCompletion (ahí se
    // libera el escrow y se cobra la comisión) — mismo criterio que
    // ServiceRequest, para que la comisión siempre se cobre al cerrar.
    if (status === 'CLOSED') {
      throw new ForbiddenException(
        'Solo el comprador puede confirmar la finalización de un pedido'
      );
    }

    if (status === 'CANCELLED') {
      return { data: await this.cancelOrder(order) };
    }
    const updated = await this.prisma.catalogOrder.update({
      where: { id },
      data: { status, statusUpdatedAt: new Date() },
    });
    return { data: updated };
  }

  private async releasePlatformRide(rideId: string) {
    const ride = await this.prisma.ride.findUnique({
      where: { id: rideId },
      select: { status: true, driverId: true },
    });
    if (!ride || (ride.status !== 'PENDING' && ride.status !== 'ACCEPTED')) {
      return;
    }
    await this.prisma.ride.updateMany({
      where: { id: rideId, status: ride.status },
      data: {
        status: 'CANCELLED',
        cancelledAt: new Date(),
        cancelReason: 'El pedido se canceló',
      },
    });
    if (ride.driverId) {
      await this.notifications.createForUser(
        ride.driverId,
        {
          type: 'ACTIVITY',
          title: 'Envío cancelado',
          message:
            'El local canceló el pedido: ya no hace falta que lo lleves.',
          link: '/rides',
        },
        { telegram: true }
      );
    }
  }

  // El comprador cancela su pedido mientras el comercio todavía no lo
  // atendió (PENDING/SEEN). Antes no podía: si el comercio nunca respondía,
  // la garantía quedaba retenida sin salida.
  async cancelOrderByBuyer(id: string, requesterId: string) {
    const order = await this.prisma.catalogOrder.findUnique({ where: { id } });
    if (!order) throw new NotFoundException('Pedido no encontrado');
    if (order.requesterId !== requesterId) throw new ForbiddenException();
    if (order.status !== 'PENDING' && order.status !== 'SEEN') {
      throw new BadRequestException(
        'Solo puedes cancelar un pedido que el comercio todavía no atendió'
      );
    }
    return { data: await this.cancelOrder(order) };
  }

  /**
   * Cancela un pedido: reembolsa la garantía retenida (si hay) y devuelve el
   * stock que se descontó al crearlo. Lo usan el comercio, el comprador y la
   * expiración automática. Un pedido en disputa no se toca: lo resuelve un admin.
   */
  private async cancelOrder(order: {
    id: string;
    status: CatalogOrderStatus;
    escrowStatus: string;
    escrowAmount: Prisma.Decimal | null;
    requesterId: string | null;
    deliveryRideId?: string | null;
  }) {
    if (order.escrowStatus === 'DISPUTED') {
      throw new BadRequestException(
        'El pedido tiene una disputa abierta; la resuelve un administrador'
      );
    }
    // Toma el pedido con un UPDATE condicionado al estado leído: dos
    // cancelaciones simultáneas (o cancelar + expirar) no reembolsan ni
    // devuelven stock dos veces.
    const claimed = await this.prisma.catalogOrder.updateMany({
      where: { id: order.id, status: order.status },
      data: { status: 'CANCELLED', statusUpdatedAt: new Date() },
    });
    if (claimed.count !== 1) {
      throw new BadRequestException('El pedido ya cambió de estado');
    }

    // Envío de la plataforma: si el pedido se cancela antes de salir, se libera
    // (y se avisa al repartidor que ya lo había tomado).
    if (order.deliveryRideId) {
      await this.releasePlatformRide(order.deliveryRideId).catch(() => {});
    }

    // La entrega ligada al pedido (si ya se creó) se cancela también y el
    // repartidor se entera: antes quedaba abierta y el repartidor iba igual.
    await this.deliveries
      .cancelForCatalogOrder(order.id, 'El pedido se canceló')
      .catch(() => {});

    await this.restoreStock(order.id).catch((err) =>
      this.logger.error(
        `No se pudo devolver el stock del pedido ${order.id}: ${(err as Error).message}`
      )
    );

    if (
      order.escrowStatus === 'HELD' &&
      isPositive(order.escrowAmount) &&
      order.requesterId
    ) {
      await this.escrow.refund({
        entityType: 'CATALOG_ORDER',
        entityId: order.id,
        payerId: order.requesterId,
        amount: order.escrowAmount!,
      });
      return this.prisma.catalogOrder.update({
        where: { id: order.id },
        data: { escrowStatus: 'REFUNDED' },
      });
    }
    return this.prisma.catalogOrder.findUnique({ where: { id: order.id } });
  }

  // Devuelve el stock descontado en createOrder (packs: a sus componentes) y
  // revierte el contador de "más vendidos".
  private async restoreStock(orderId: string) {
    const items = await this.prisma.catalogOrderItem.findMany({
      where: { orderId },
      select: { productId: true, quantity: true, isBundle: true },
    });
    if (!items.length) return;

    const bundleIds = items.filter((i) => i.isBundle).map((i) => i.productId);
    const bundles = bundleIds.length
      ? await this.prisma.productBundleItem.findMany({
          where: { bundleProductId: { in: bundleIds } },
          select: {
            bundleProductId: true,
            componentProductId: true,
            quantity: true,
          },
        })
      : [];

    const dishIds = items.filter((i) => !i.isBundle).map((i) => i.productId);
    const recipes = dishIds.length
      ? await this.prisma.productRecipeItem.findMany({
          where: { dishProductId: { in: dishIds } },
          select: {
            dishProductId: true,
            ingredientProductId: true,
            quantity: true,
          },
        })
      : [];

    const restock = new Map<string, number>();
    for (const item of items) {
      const recipe = item.isBundle
        ? []
        : recipes.filter((r) => r.dishProductId === item.productId);
      if (recipe.length) {
        for (const r of recipe) {
          restock.set(
            r.ingredientProductId,
            (restock.get(r.ingredientProductId) ?? 0) +
              r.quantity * item.quantity
          );
        }
      } else if (item.isBundle) {
        for (const c of bundles.filter(
          (b) => b.bundleProductId === item.productId
        )) {
          restock.set(
            c.componentProductId,
            (restock.get(c.componentProductId) ?? 0) +
              c.quantity * item.quantity
          );
        }
      } else {
        restock.set(
          item.productId,
          (restock.get(item.productId) ?? 0) + item.quantity
        );
      }
    }

    await this.prisma.$transaction(async (tx) => {
      for (const [productId, qty] of restock) {
        // updateMany: un producto borrado desde el pedido no rompe nada.
        await tx.product.updateMany({
          where: { id: productId },
          data: { stock: { increment: qty } },
        });
        const product = await tx.product.findUnique({
          where: { id: productId },
          select: { stock: true, minStock: true, status: true },
        });
        // Solo recalcula estados de stock; UNAVAILABLE lo puso el comercio.
        if (product && product.status !== ProductStatus.UNAVAILABLE) {
          const status =
            product.stock === 0
              ? ProductStatus.OUT_OF_STOCK
              : product.stock <= product.minStock
                ? ProductStatus.LOW_STOCK
                : ProductStatus.AVAILABLE;
          if (status !== product.status) {
            await tx.product.update({
              where: { id: productId },
              data: { status },
            });
          }
        }
      }
      for (const item of items) {
        await tx.product.updateMany({
          where: { id: item.productId, salesCount: { gte: item.quantity } },
          data: { salesCount: { decrement: item.quantity } },
        });
      }
    });
  }

  // El comprador (requester) confirma que recibió el pedido. Solo desde
  // CONTACTED, y habilita la reseña verificada del comercio. Libera el
  // escrow al comercio (menos la comisión de plataforma si la paga el
  // comercio) — mismo patrón que ServicesService.confirmServiceRequestCompletion.
  async confirmOrderCompletion(id: string, requesterId: string) {
    const order = await this.prisma.catalogOrder.findUnique({ where: { id } });
    if (!order) throw new NotFoundException('Pedido no encontrado');
    if (order.requesterId !== requesterId) throw new ForbiddenException();
    if (order.status !== 'CONTACTED')
      throw new ForbiddenException(
        'Solo puedes confirmar un pedido que ya fue contactado por el comercio'
      );
    return { data: await this.completeOrder(order) };
  }

  // Cierre del pedido: cobra la comisión y libera la garantía. Lo dispara
  // el comprador al confirmar o la auto-liberación por plazo.
  private async completeOrder(
    order: NonNullable<
      Awaited<ReturnType<PrismaService['catalogOrder']['findUnique']>>
    >
  ) {
    const id = order.id;
    // Toma el pedido (CONTACTED → CLOSED) antes de mover dinero: confirmar y
    // auto-liberar a la vez no cobran ni liberan dos veces.
    const claimed = await this.prisma.catalogOrder.updateMany({
      where: { id, status: 'CONTACTED', escrowStatus: order.escrowStatus },
      data: { status: 'CLOSED', statusUpdatedAt: new Date() },
    });
    if (claimed.count !== 1) {
      throw new BadRequestException('El pedido ya cambió de estado');
    }

    const update: any = { status: 'CLOSED' };
    const hasEscrow =
      order.escrowStatus === 'HELD' && isPositive(order.escrowAmount);
    const commerce = await this.prisma.commerce.findUnique({
      where: { id: order.commerceId },
      select: {
        userId: true,
        name: true,
        settings: {
          select: {
            loyaltyEnabled: true,
            loyaltyStampsRequired: true,
            loyaltyReward: true,
          },
        },
      },
    });

    // La comisión se cobra en todo pedido cerrado, con o sin garantía (antes
    // solo con garantía, y la mayoría de las ventas quedaban sin comisión).
    // - Ya cobrada al comprador al crear (payer CLIENT, platformFeeAmount):
    //   está dentro de la garantía y se queda en la plataforma; se libera al
    //   comercio solo el resto.
    // - Si no: se calcula ahora a cargo del comercio. Con garantía se
    //   descuenta de lo liberado (COLLECTED); sin garantía el comprador le
    //   pagó directo al comercio, así que va a su estado de cuenta (PENDING).
    let retainedFee = toDecimal(0);
    if (commerce && isPositive(order.platformFeeAmount)) {
      // Ya cobrada al comprador al crear (payer CLIENT): se registra como
      // cobrada (está dentro de la garantía) para que conste en la
      // contabilidad del comercio sin facturársela.
      retainedFee = toDecimal(order.platformFeeAmount!);
      await this.platformFees.chargeProviderFee(
        'CATALOG_ORDER',
        commerce.userId,
        toNumber(order.platformFeeAmount!),
        `FEE-CATALOG-${id}`,
        { catalogOrderId: id, payer: 'CLIENT' },
        { collected: true }
      );
    } else if (commerce && !isPositive(order.platformFeeRate)) {
      const feeConfig = await this.platformFees.resolveFeeConfig(
        'CATALOG_ORDER',
        commerce.userId
      );
      const base = hasEscrow ? order.escrowAmount : order.totalEstimate;
      if (feeConfig && isPositive(base)) {
        const { feeAmount } = this.platformFees.calculateFee(base!, feeConfig);
        await this.platformFees.chargeProviderFee(
          'CATALOG_ORDER',
          commerce.userId,
          feeAmount,
          `FEE-CATALOG-${id}`,
          { catalogOrderId: id },
          { collected: hasEscrow }
        );
        if (hasEscrow) retainedFee = toDecimal(feeAmount);
        update.platformFeeRate = feeConfig.rate;
        update.platformFeeAmount = feeAmount;
      }
    }

    if (hasEscrow) {
      const releaseAmount = sub(order.escrowAmount!, retainedFee);
      if (commerce && gt(releaseAmount, 0)) {
        await this.escrow.release({
          entityType: 'CATALOG_ORDER',
          entityId: id,
          payeeId: commerce.userId,
          amount: releaseAmount,
        });
      }
      update.escrowStatus = 'RELEASED';
    }

    const closed = await this.prisma.catalogOrder.update({
      where: { id },
      data: update,
    });
    // Sello de la tarjeta de fidelidad (si la tienda tiene programa): sin await,
    // un fallo del aviso no afecta el cierre del pedido.
    if (order.requesterId && commerce) {
      this.notifyLoyaltyStamp(
        order.requesterId,
        order.commerceId,
        commerce.name,
        commerce.settings
      ).catch((e) =>
        this.logger.warn(`Aviso de sello falló: ${(e as Error).message}`)
      );
    }
    return closed;
  }

  private async notifyLoyaltyStamp(
    userId: string,
    commerceId: string,
    storeName: string,
    settings: Parameters<typeof programFrom>[0]
  ) {
    const program = programFrom(settings);
    if (!program) return;
    const progress = progressFrom(
      await countStamps(this.prisma, userId, commerceId),
      program.required
    );
    await this.notifications.notifyLoyaltyStamp(userId, {
      storeName,
      stamps: progress.stamps,
      required: progress.required,
      reward: program.reward,
      complete: progress.canRedeem,
    });
  }

  /**
   * Plazos de la garantía (cron cada hora):
   * - PENDING/SEEN sin respuesta del comercio en CATALOG_ESCROW_RESPONSE_DAYS
   *   (3 por defecto) → se cancela y se reembolsa al comprador.
   * - CONTACTED sin confirmación ni disputa del comprador en
   *   CATALOG_ESCROW_AUTO_RELEASE_DAYS (7 por defecto) → se cierra y se
   *   libera al comercio, como si el comprador confirmara.
   * Los pedidos en disputa no se tocan. Sin estos plazos el dinero podía
   * quedar retenido para siempre.
   */
  async enforceEscrowDeadlines(now = new Date()) {
    const { responseDays, autoReleaseDays } = appConfig.catalogEscrow();
    const before = (d: number) => new Date(now.getTime() - d * 86_400_000);
    const olderThan = (cutoff: Date) => ({
      OR: [
        { statusUpdatedAt: { lt: cutoff } },
        { statusUpdatedAt: null, createdAt: { lt: cutoff } },
      ],
    });

    const [unanswered, unconfirmed, delivered] = await Promise.all([
      // Sin respuesta del comercio: con o sin garantía (sin garantía, el
      // pedido igual tenía el stock reservado indefinidamente).
      this.prisma.catalogOrder.findMany({
        where: {
          escrowStatus: { in: ['HELD', 'NONE'] },
          status: { in: ['PENDING', 'SEEN'] },
          ...olderThan(before(responseDays)),
        },
        take: 100,
      }),
      this.prisma.catalogOrder.findMany({
        where: {
          escrowStatus: 'HELD',
          status: 'CONTACTED',
          ...olderThan(before(autoReleaseDays)),
        },
        take: 100,
      }),
      // El comercio marcó el pedido entregado y el comprador no confirmó ni
      // reportó en 72 h: se cierra (y se registra la comisión). Antes, sin
      // garantía, estos pedidos quedaban CONTACTED para siempre y la venta
      // nunca generaba comisión.
      this.prisma.catalogOrder.findMany({
        where: {
          escrowStatus: { in: ['HELD', 'NONE'] },
          status: 'CONTACTED',
          commerceCompletedAt: { lte: before(CATALOG_AUTO_CLOSE_HOURS / 24) },
        },
        take: 100,
      }),
    ]);

    let refunded = 0;
    let released = 0;
    for (const order of unanswered) {
      try {
        await this.cancelOrder(order);
        refunded++;
        if (order.requesterId) {
          const hadEscrow = order.escrowStatus === 'HELD';
          this.notifications
            .createForUser(order.requesterId, {
              type: NotificationType.ORDER,
              title: hadEscrow
                ? 'Pedido cancelado y reembolsado'
                : 'Pedido cancelado',
              message: hadEscrow
                ? `${order.commerceName} no respondió a tu pedido a tiempo. Te devolvimos el dinero a la billetera.`
                : `${order.commerceName} no respondió a tu pedido a tiempo, así que lo cancelamos.`,
              link: '/my-orders',
            })
            .catch(() => {});
        }
      } catch (err) {
        this.logger.warn(
          `No se pudo expirar el pedido ${order.id}: ${(err as Error).message}`
        );
      }
    }
    // Un reporte abierto del comprador frena el cierre automático: lo revisa
    // soporte antes de cobrar la comisión.
    const byId = new Map(
      [...unconfirmed, ...delivered].map((o) => [o.id, o] as const)
    );
    const reported = byId.size
      ? await this.prisma.report.findMany({
          where: {
            entityType: 'CATALOG_ORDER',
            entityId: { in: [...byId.keys()] },
            status: { in: ['PENDING', 'IN_REVIEW'] },
          },
          select: { entityId: true },
        })
      : [];
    for (const r of reported) if (r.entityId) byId.delete(r.entityId);

    for (const order of byId.values()) {
      try {
        await this.completeOrder(order);
        released++;
      } catch (err) {
        this.logger.warn(
          `No se pudo auto-liberar el pedido ${order.id}: ${(err as Error).message}`
        );
      }
    }
    return { refunded, released };
  }

  /**
   * Cuando el repartidor completa la entrega de un pedido, el pedido pasa a
   * «entregado» solo (antes el comercio tenía que acordarse de marcarlo) y
   * empieza el plazo del comprador para confirmar o reportar. No cierra el
   * pedido ni libera la garantía: eso sigue siendo del comprador (o del plazo).
   * El plazo cuenta desde la hora real de la entrega. Devuelve cuántos pedidos
   * pasaron a entregados.
   */
  async syncCarrierDeliveries(now = new Date()): Promise<number> {
    const orders = await this.prisma.catalogOrder.findMany({
      where: {
        status: 'CONTACTED',
        commerceCompletedAt: null,
        escrowStatus: { not: 'DISPUTED' },
        delivery: { is: { status: 'DELIVERED' } },
      },
      select: {
        id: true,
        requesterId: true,
        commerceName: true,
        delivery: { select: { deliveredAt: true } },
      },
      take: 100,
    });
    let marked = 0;
    for (const order of orders) {
      try {
        // Compuerta atómica: si el comercio ya lo marcó (o cambió de estado)
        // entre la lectura y ahora, no se toca ni se avisa dos veces.
        const claimed = await this.prisma.catalogOrder.updateMany({
          where: {
            id: order.id,
            status: 'CONTACTED',
            commerceCompletedAt: null,
          },
          data: { commerceCompletedAt: order.delivery?.deliveredAt ?? now },
        });
        if (claimed.count !== 1) continue;
        marked++;
        if (order.requesterId) {
          this.notifications
            .createForUser(order.requesterId, {
              type: NotificationType.ORDER,
              title: 'Tu pedido fue entregado',
              message: `El repartidor entregó tu pedido de ${order.commerceName}. Confírmalo o reporta un problema en las próximas ${CATALOG_AUTO_CLOSE_HOURS} h; si no, se cerrará automáticamente.`,
              link: '/my-orders',
            })
            .catch(() => {});
        }
      } catch (err) {
        this.logger.warn(
          `No se pudo marcar entregado el pedido ${order.id}: ${(err as Error).message}`
        );
      }
    }
    return marked;
  }

  // El comercio avisa que entregó el pedido. El comprador tiene
  // CATALOG_AUTO_CLOSE_HOURS para confirmar o reportar un problema; si no hace
  // nada, enforceEscrowDeadlines lo cierra (registra la comisión y, si había
  // garantía, la libera).
  async markOrderDelivered(id: string, commerceId: string) {
    const order = await this.prisma.catalogOrder.findUnique({ where: { id } });
    if (!order) throw new NotFoundException('Pedido no encontrado');
    if (order.commerceId !== commerceId) throw new ForbiddenException();
    if (order.status !== 'CONTACTED') {
      throw new BadRequestException(
        'Solo puedes marcar como entregado un pedido en curso (contactado)'
      );
    }
    if (order.escrowStatus === 'DISPUTED') {
      throw new BadRequestException(
        'Hay una disputa abierta: soporte la está revisando'
      );
    }
    if (order.commerceCompletedAt) return { data: order };

    const updated = await this.prisma.catalogOrder.update({
      where: { id },
      data: { commerceCompletedAt: new Date() },
    });
    if (order.requesterId) {
      this.notifications
        .createForUser(order.requesterId, {
          type: NotificationType.ORDER,
          title: 'Tu pedido fue entregado',
          message: `${order.commerceName} marcó tu pedido como entregado. Confírmalo o reporta un problema en las próximas ${CATALOG_AUTO_CLOSE_HOURS} h; si no, se cerrará automáticamente.`,
          link: '/my-orders',
        })
        .catch(() => {});
    }
    return { data: updated };
  }

  // El comprador O el comercio pueden disputar un pedido con garantía
  // retenida (HELD) cuando no están de acuerdo con cómo terminó — congela
  // la liberación/reembolso automáticos hasta que un admin la resuelva.
  async disputeOrder(id: string, userId: string, reason: string) {
    const order = await this.prisma.catalogOrder.findUnique({ where: { id } });
    if (!order) throw new NotFoundException('Pedido no encontrado');

    const commerce = await this.prisma.commerce.findUnique({
      where: { id: order.commerceId },
      select: { userId: true },
    });
    if (order.requesterId !== userId && commerce?.userId !== userId) {
      throw new ForbiddenException('No tienes permiso');
    }
    if (order.status !== 'CONTACTED') {
      throw new BadRequestException(
        'Solo se puede disputar un pedido en curso (contactado)'
      );
    }

    const dispute = await this.escrow.openDispute({
      entityType: 'CATALOG_ORDER',
      entityId: id,
      raisedById: userId,
      reason,
    });

    const counterpartyId =
      userId === order.requesterId ? commerce?.userId : order.requesterId;
    if (counterpartyId) {
      this.notifications
        .notifyEscrowDisputeOpened(counterpartyId, order.commerceName)
        .catch(() => {});
    }

    return dispute;
  }
}
