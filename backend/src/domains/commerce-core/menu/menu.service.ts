import {
  Inject,
  Injectable,
  BadRequestException,
  Logger,
  NotFoundException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { assertBusinessText } from '../../../common/utils/business-text.util';
import { I18nService } from 'nestjs-i18n';
import { Prisma, ProductStatus } from '@prisma/client';
import {
  offerDiscountPercent,
  startsNotifiableOffer,
  priceDropPercent,
} from '../../../common/utils/offer.util';
import { parseExpiry } from '../../operations/stock-losses/expiry.util';
import { PrismaService } from '../../../prisma/prisma.service';
import { CommerceResolverService } from '../../../common/commerce-resolver/commerce-resolver.service';
import { NotificationsService } from '../../engagement/notifications/notifications.service';
import { normalizeGtin } from '../../../common/utils/gtin.util';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';
import { CreateProductDto, ProductStatusDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { CreateBundleDto } from './dto/create-bundle.dto';
import { UpdateStockDto, StockUpdateType } from './dto/update-stock.dto';
import { SetRecipeDto } from './dto/set-recipe.dto';
import { QueryProductsDto } from './dto/query-products.dto';
import {
  PlanLimitsFacade,
  PLAN_LIMITS_FACADE,
} from '../../money/plans/plan-limits.facade';
import { normalizeTags } from '../../../common/utils/tags.util';
import {
  isWholeUnit,
  splitStock,
} from '../../../common/utils/stock-fraction.util';
import { MAX_FEATURED_PRODUCTS } from '../../../common/utils/store-theme.util';

// Estado derivado del stock: lo único que decide si un producto con
// existencias es AVAILABLE o LOW_STOCK. UNAVAILABLE (pausado a mano o por
// deuda) NO se deriva nunca de aquí — sólo lo cambia quien pausa/reactiva.
export function deriveStockStatus(
  stock: number,
  minStock: number
): ProductStatus {
  if (stock <= 0) return ProductStatus.OUT_OF_STOCK;
  if (stock <= minStock) return ProductStatus.LOW_STOCK;
  return ProductStatus.AVAILABLE;
}

/**
 * Stock escrito por la persona (12,5 kg) → columnas `stock` + `stockFraction`.
 * Un producto por «unidad» solo admite enteros: 2,5 unidades no existe.
 */
export function stockColumns(
  amount: number,
  unit: string | null | undefined
): { stock: number; stockFraction: number } {
  const split = splitStock(amount);
  if (split.stockFraction > 0 && isWholeUnit(unit)) {
    throw new BadRequestException(
      'Este producto se vende por unidad: el stock debe ser un número entero. Cambia la unidad a kg o litros para usar decimales.'
    );
  }
  return split;
}

// Avisos de oferta a seguidores: 1 por tienda al día, a los últimos 500 seguidores.
const OFFER_NOTICE_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const MAX_OFFER_NOTICE_FOLLOWERS = 500;
const FAVORITE_ALERT_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const MAX_FAVORITE_ALERTS = 500;

/** El precio anterior de una oferta debe ser mayor que el precio actual. */
export function assertCompareAtPrice(
  price: number,
  compareAtPrice: number | null | undefined
) {
  if (compareAtPrice == null) return;
  if (!(compareAtPrice > price)) {
    throw new BadRequestException(
      'El precio anterior debe ser mayor que el precio actual'
    );
  }
}

/** Un destacado más solo cabe si no se llegó al máximo de la tienda. */
export function assertFeaturedRoom(otherFeatured: number) {
  if (otherFeatured >= MAX_FEATURED_PRODUCTS) {
    throw new ConflictException(
      `Ya tienes ${MAX_FEATURED_PRODUCTS} productos destacados. Quita uno para destacar otro.`
    );
  }
}

/**
 * Fin de oferta: obligatorio y futuro cuando se fija un precio anterior.
 * Devuelve la fecha a guardar (null sin oferta) o undefined si no hay nada
 * que tocar (ofertas anteriores sin fecha siguen editables sin tocar la oferta).
 */
export function resolveOfferEnd(
  dto: { compareAtPrice?: number | null; offerEndsAt?: string | null },
  current: { compareAtPrice: unknown; offerEndsAt: Date | null } | null,
  now = new Date()
): Date | null | undefined {
  const touched =
    dto.compareAtPrice !== undefined || dto.offerEndsAt !== undefined;
  if (!touched) return undefined;
  const nextCompare =
    dto.compareAtPrice !== undefined
      ? dto.compareAtPrice
      : (current?.compareAtPrice ?? null);
  if (nextCompare == null) return null;
  const raw =
    dto.offerEndsAt !== undefined
      ? dto.offerEndsAt
      : (current?.offerEndsAt ?? null);
  if (raw == null) {
    throw new BadRequestException('Indica hasta cuándo dura la oferta');
  }
  const ends = new Date(raw);
  if (Number.isNaN(ends.getTime()) || ends.getTime() <= now.getTime()) {
    throw new BadRequestException(
      'El fin de la oferta debe ser una fecha futura'
    );
  }
  return ends;
}

/**
 * GTIN del formulario → valor a guardar. `undefined` = no se tocó; vacío/null =
 * quitarlo; un código inválido se rechaza (un GTIN mal cargado compararía
 * productos distintos como si fueran el mismo).
 */
function parseGtinInput(raw: string | null | undefined) {
  if (raw === undefined) return undefined;
  if (raw === null || raw.trim() === '') return null;
  const gtin = normalizeGtin(raw);
  if (!gtin) {
    throw new BadRequestException(
      'El código de barras no es válido (revisa los dígitos)'
    );
  }
  return gtin;
}

/** Fecha de vencimiento del producto: undefined = no tocar, null = quitar. */
function resolveExpiry(value: string | null | undefined) {
  const parsed = parseExpiry(value);
  if (value && !parsed) {
    throw new BadRequestException('La fecha de vencimiento no es válida');
  }
  return parsed;
}

@Injectable()
export class MenuService {
  private readonly logger = new Logger(MenuService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly commerceResolver: CommerceResolverService,
    private readonly notifications: NotificationsService,
    @Inject(PLAN_LIMITS_FACADE) private readonly planLimits: PlanLimitsFacade,
    private readonly i18n: I18nService
  ) {}

  // ─── Helpers ────────────────────────────────────────────────────────────────

  // Ya no auto-crea el Commerce (antes resolveOrCreate): abrir el menú le
  // creaba uno a cualquiera, incluido SUPERADMIN (que bypassea permisos). El
  // Commerce se crea al aprobar el perfil — ver shouldProvisionCommerce. El
  // acceso lo cortan antes ModuleAccessGuard (menu ∈ COMMERCE_BOUND_MODULES
  // → HAS_COMMERCE) y la matriz de permisos.
  private async getCommerceId(userId: string): Promise<string> {
    return this.commerceResolver.resolve(userId);
  }

  // La deuda es del dueño del comercio, aunque opere un empleado.
  private async assertOwnerCanPublish(commerceId: string) {
    const commerce = await this.prisma.commerce.findUnique({
      where: { id: commerceId },
      select: { userId: true },
    });
    if (commerce) await this.planLimits.assertCanPublish(commerce.userId);
  }

  private async assertCategoryOwnership(
    categoryId: string,
    commerceId: string
  ) {
    const category = await this.prisma.category.findUnique({
      where: { id: categoryId },
    });
    if (!category)
      throw new NotFoundException(this.i18n.t('menu.category.not_found'));
    if (category.commerceId !== commerceId)
      throw new ForbiddenException(this.i18n.t('common.errors.access_denied'));
    return category;
  }

  private async assertProductOwnership(productId: string, commerceId: string) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
    });
    if (!product)
      throw new NotFoundException(this.i18n.t('menu.product.not_found'));
    if (product.commerceId !== commerceId)
      throw new ForbiddenException(this.i18n.t('common.errors.access_denied'));
    return product;
  }

  // ─── Categories ─────────────────────────────────────────────────────────────

  async getCategories(userId: string) {
    const commerceId = await this.getCommerceId(userId);
    return this.prisma.category.findMany({
      where: { commerceId },
      include: { _count: { select: { products: true } } },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  async createCategory(userId: string, dto: CreateCategoryDto) {
    const commerceId = await this.getCommerceId(userId);
    const exists = await this.prisma.category.findUnique({
      where: { name_commerceId: { name: dto.name, commerceId } },
    });
    if (exists)
      throw new ConflictException(this.i18n.t('menu.category.name_taken'));

    // Nueva categoría al final del orden manual — mismo criterio que
    // SearchTabsService.create (count como siguiente sortOrder).
    const count = await this.prisma.category.count({ where: { commerceId } });
    return this.prisma.category.create({
      data: { ...dto, commerceId, sortOrder: count },
    });
  }

  // Drag-and-drop en /menu: el índice de cada id en el array recibido se
  // convierte en su sortOrder — mismo patrón que SearchTabsService.reorder.
  async reorderCategories(userId: string, categoryIds: string[]) {
    const commerceId = await this.getCommerceId(userId);
    const owned = await this.prisma.category.findMany({
      where: { id: { in: categoryIds }, commerceId },
      select: { id: true },
    });
    if (owned.length !== categoryIds.length) {
      throw new ForbiddenException(this.i18n.t('common.errors.access_denied'));
    }

    await this.prisma.$transaction(
      categoryIds.map((id, index) =>
        this.prisma.category.update({
          where: { id },
          data: { sortOrder: index },
        })
      )
    );
    return this.getCategories(userId);
  }

  async updateCategory(
    userId: string,
    categoryId: string,
    dto: UpdateCategoryDto
  ) {
    const commerceId = await this.getCommerceId(userId);
    await this.assertCategoryOwnership(categoryId, commerceId);

    if (dto.name) {
      const exists = await this.prisma.category.findUnique({
        where: { name_commerceId: { name: dto.name, commerceId } },
      });
      if (exists && exists.id !== categoryId)
        throw new ConflictException(this.i18n.t('menu.category.name_taken'));
    }

    return this.prisma.category.update({
      where: { id: categoryId },
      data: dto,
    });
  }

  async deleteCategory(userId: string, categoryId: string) {
    const commerceId = await this.getCommerceId(userId);
    await this.assertCategoryOwnership(categoryId, commerceId);

    const productCount = await this.prisma.product.count({
      where: { categoryId },
    });
    if (productCount > 0)
      throw new ConflictException(this.i18n.t('menu.category.has_products'));

    await this.prisma.category.delete({ where: { id: categoryId } });
  }

  // ─── Products ────────────────────────────────────────────────────────────────

  async getProducts(userId: string, query: QueryProductsDto = {}) {
    const commerceId = await this.getCommerceId(userId);
    const page = Math.max(1, parseInt(query.page ?? '1'));
    const limit = Math.min(100, Math.max(1, parseInt(query.limit ?? '20')));
    const skip = (page - 1) * limit;

    const where: Prisma.ProductWhereInput = { commerceId };
    if (query.categoryId) where.categoryId = query.categoryId;
    if (query.status) where.status = query.status;
    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { brand: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        include: {
          category: { select: { id: true, name: true, color: true } },
        },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        skip,
        take: limit,
      }),
      this.prisma.product.count({ where }),
    ]);

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  // Todos los productos del comercio sin paginar, para el selector de venta
  // (crear una Order necesita poder buscar en TODO el catálogo, no solo la
  // página visible de /inventory) — select mínimo para no traer campos que
  // ese flujo no usa.
  async getProductsForSelector(userId: string, search?: string) {
    const commerceId = await this.getCommerceId(userId);
    return this.prisma.product.findMany({
      where: {
        commerceId,
        status: { not: 'UNAVAILABLE' },
        ...(search
          ? { name: { contains: search, mode: 'insensitive' as const } }
          : {}),
      },
      select: {
        id: true,
        name: true,
        price: true,
        cost: true,
        stock: true,
        stockFraction: true,
        image: true,
        unit: true,
        status: true,
      },
      orderBy: { name: 'asc' },
      take: 500,
    });
  }

  // Todos los productos del comercio sin paginar, con todos los campos que
  // necesita el CSV de exportación de Inventario — separado de getProducts
  // (que sí pagina) porque exportar SIEMPRE debe incluir el catálogo
  // completo, no solo la página que el usuario tiene visible.
  async getProductsForExport(userId: string) {
    const commerceId = await this.getCommerceId(userId);
    return this.prisma.product.findMany({
      where: { commerceId },
      include: { category: { select: { id: true, name: true, color: true } } },
      orderBy: { name: 'asc' },
    });
  }

  // Contadores agregados en SQL — antes se calculaban en el frontend
  // iterando el array completo de productos, lo que obligaba a traer todo
  // el catálogo a memoria solo para mostrar 4 números en el header.
  async getProductsStats(userId: string) {
    const commerceId = await this.getCommerceId(userId);
    const [total, lowStock, outOfStock, valueAgg] = await Promise.all([
      this.prisma.product.count({ where: { commerceId } }),
      this.prisma.product.count({
        where: { commerceId, stock: { gt: 0 }, status: 'LOW_STOCK' },
      }),
      this.prisma.product.count({ where: { commerceId, stock: 0 } }),
      this.prisma.$queryRaw<
        { totalvalue: number | null; totalcost: number | null }[]
      >`
        SELECT SUM(price * stock)::float AS totalvalue, SUM(cost * stock)::float AS totalcost
        FROM products WHERE "commerceId" = ${commerceId}
      `,
    ]);

    return {
      total,
      lowStock,
      outOfStock,
      totalValue: valueAgg[0]?.totalvalue ?? 0,
      totalCost: valueAgg[0]?.totalcost ?? 0,
    };
  }

  async getProductsByCategory(userId: string, categoryId: string) {
    const commerceId = await this.getCommerceId(userId);
    await this.assertCategoryOwnership(categoryId, commerceId);
    return this.prisma.product.findMany({
      where: { commerceId, categoryId },
      include: { category: { select: { id: true, name: true, color: true } } },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  async createProduct(userId: string, dto: CreateProductDto) {
    assertBusinessText(dto.name, dto.description);
    const commerceId = await this.getCommerceId(userId);
    await this.planLimits.assertProductLimit(userId, commerceId);
    await this.assertCategoryOwnership(dto.categoryId, commerceId);

    // Nuevo producto al final del orden manual de SU categoría (no del
    // comercio completo) — el reorder por drag-and-drop es por categoría.
    const sortOrder = await this.prisma.product.count({
      where: { categoryId: dto.categoryId },
    });

    const { categoryId, gtin: rawGtin, expiresAt: rawExpiry, ...rest } = dto;
    const gtin = parseGtinInput(rawGtin);
    const expiresAt = resolveExpiry(rawExpiry);
    assertCompareAtPrice(dto.price, dto.compareAtPrice);
    const offerEndsAt = resolveOfferEnd(dto, null);
    if (dto.isFeatured) {
      assertFeaturedRoom(
        await this.prisma.product.count({
          where: { commerceId, isFeatured: true },
        })
      );
    }
    if ((dto.maxStock ?? 100) < (dto.minStock ?? 5)) {
      throw new ConflictException(
        'El stock máximo no puede ser menor que el stock mínimo'
      );
    }
    const initialStock = stockColumns(dto.stock ?? 0, dto.unit);
    if (dto.status !== ProductStatusDto.UNAVAILABLE) {
      rest.status = deriveStockStatus(
        initialStock.stock,
        dto.minStock ?? 5
      ) as unknown as typeof rest.status;
    }
    const created = await this.prisma.product.create({
      data: {
        ...rest,
        ...initialStock,
        ...(gtin !== undefined ? { gtin } : {}),
        ...(offerEndsAt !== undefined ? { offerEndsAt } : {}),
        ...(expiresAt !== undefined ? { expiresAt } : {}),
        tags: normalizeTags(dto.tags) ?? [],
        categoryId,
        commerceId,
        sortOrder,
      },
      include: { category: { select: { id: true, name: true, color: true } } },
    });
    this.announceOffer(commerceId, null, created);
    return created;
  }

  /**
   * Copia un producto del propio comercio para editarlo como uno nuevo
   * (variantes de sabor, tamaño, etc.). La copia queda al final de su categoría,
   * sin destacar, sin oferta, sin código de barras y con ventas en cero. No copia
   * packs ni recetas: dependen de otros productos y se arman aparte.
   */
  async duplicateProduct(userId: string, productId: string) {
    const commerceId = await this.getCommerceId(userId);
    const source = await this.prisma.product.findFirst({
      where: { id: productId, commerceId },
    });
    if (!source) {
      throw new NotFoundException('Producto no encontrado');
    }
    if (source.isBundle) {
      throw new ConflictException(
        'Los packs no se pueden duplicar: crea uno nuevo con sus componentes'
      );
    }
    await this.planLimits.assertProductLimit(userId, commerceId);

    const sortOrder = await this.prisma.product.count({
      where: { categoryId: source.categoryId },
    });
    const suffix = ' (copia)';
    const name = `${source.name.slice(0, 120 - suffix.length)}${suffix}`;
    return this.prisma.product.create({
      data: {
        name,
        description: source.description,
        price: source.price,
        cost: source.cost,
        stock: source.stock,
        minStock: source.minStock,
        maxStock: source.maxStock,
        unit: source.unit,
        status: source.status,
        image: source.image,
        preparationTime: source.preparationTime,
        calories: source.calories,
        ingredients: source.ingredients,
        allergens: source.allergens,
        tags: source.tags,
        brand: source.brand,
        forSale: source.forSale,
        bnplEligible: source.bnplEligible,
        minMarginPct: source.minMarginPct,
        categoryId: source.categoryId,
        subcategoryId: source.subcategoryId,
        commerceId,
        sortOrder,
      },
      include: { category: { select: { id: true, name: true, color: true } } },
    });
  }

  // Drag-and-drop dentro de una categoría en /menu: el índice de cada id en
  // el array recibido se convierte en su sortOrder. A diferencia de
  // reorderCategories, no recibe categoryId explícito — se infiere y valida
  // a partir de los productos mismos (deben ser todos de la misma categoría,
  // y esa categoría debe ser del comercio del usuario).
  async reorderProducts(userId: string, productIds: string[]) {
    const commerceId = await this.getCommerceId(userId);
    const owned = await this.prisma.product.findMany({
      where: { id: { in: productIds }, commerceId },
      select: { id: true, categoryId: true },
    });
    if (owned.length !== productIds.length) {
      throw new ForbiddenException(this.i18n.t('common.errors.access_denied'));
    }
    const distinctCategories = new Set(owned.map((p) => p.categoryId));
    if (distinctCategories.size > 1) {
      throw new ConflictException(
        'Todos los productos deben pertenecer a la misma categoría para reordenarlos'
      );
    }

    await this.prisma.$transaction(
      productIds.map((id, index) =>
        this.prisma.product.update({
          where: { id },
          data: { sortOrder: index },
        })
      )
    );
    return this.prisma.product.findMany({
      where: { id: { in: productIds } },
      include: { category: { select: { id: true, name: true, color: true } } },
      orderBy: { sortOrder: 'asc' },
    });
  }

  async updateProduct(
    userId: string,
    productId: string,
    dto: UpdateProductDto
  ) {
    assertBusinessText(dto.name, dto.description);
    const commerceId = await this.getCommerceId(userId);
    const current = await this.assertProductOwnership(productId, commerceId);

    if (
      current.isBundle &&
      (dto.stock !== undefined || dto.cost !== undefined)
    ) {
      throw new ConflictException(
        'El stock y el costo de un pack se resuelven desde sus componentes'
      );
    }
    const minStock = dto.minStock ?? current.minStock;
    const maxStock = dto.maxStock ?? current.maxStock;
    if (maxStock < minStock) {
      throw new ConflictException(
        'El stock máximo no puede ser menor que el stock mínimo'
      );
    }

    if (dto.categoryId) {
      await this.assertCategoryOwnership(dto.categoryId, commerceId);
    }
    // Volver a poner a la venta (lo que pausa la suspensión por deuda).
    if (dto.forSale === true || dto.status === ProductStatus.AVAILABLE) {
      await this.assertOwnerCanPublish(commerceId);
    }

    const { categoryId, gtin: rawGtin, expiresAt: rawExpiry, ...rest } = dto;
    const gtin = parseGtinInput(rawGtin);
    const expiresAt = resolveExpiry(rawExpiry);
    // Oferta: el precio anterior debe seguir siendo mayor que el precio. Si el
    // dueño sube el precio hasta alcanzarlo sin tocar la oferta, la oferta
    // terminó: se quita en vez de rechazar el cambio.
    const nextPrice = dto.price ?? Number(current.price);
    if (dto.isFeatured === true && !current.isFeatured) {
      assertFeaturedRoom(
        await this.prisma.product.count({
          where: { commerceId, isFeatured: true, id: { not: productId } },
        })
      );
    }
    let offerEndsAt: Date | null | undefined;
    if (dto.compareAtPrice !== undefined) {
      assertCompareAtPrice(nextPrice, dto.compareAtPrice);
    }
    if (dto.compareAtPrice !== undefined || dto.offerEndsAt !== undefined) {
      offerEndsAt = resolveOfferEnd(dto, current);
    }
    if (
      dto.compareAtPrice === undefined &&
      dto.price !== undefined &&
      current.compareAtPrice != null &&
      Number(current.compareAtPrice) <= nextPrice
    ) {
      rest.compareAtPrice = null;
      offerEndsAt = null;
    }
    // Si cambia stock/mínimo o se reactiva, el estado se recalcula: no se
    // acepta AVAILABLE a mano sobre un producto sin existencias.
    const stockData =
      dto.stock !== undefined
        ? stockColumns(dto.stock, dto.unit ?? current.unit)
        : null;
    const stockTouched = dto.stock !== undefined || dto.minStock !== undefined;
    const wantsActive =
      dto.status !== undefined && dto.status !== ProductStatus.UNAVAILABLE;
    const staysPaused =
      dto.status === ProductStatus.UNAVAILABLE ||
      (dto.status === undefined &&
        current.status === ProductStatus.UNAVAILABLE);
    if (!current.isBundle && !staysPaused && (stockTouched || wantsActive)) {
      const isDish = (await this.recipeDishIds([productId])).has(productId);
      rest.status = (isDish
        ? ProductStatus.AVAILABLE
        : deriveStockStatus(
            stockData?.stock ?? current.stock,
            minStock
          )) as unknown as typeof rest.status;
    }
    const updated = await this.prisma.product.update({
      where: { id: productId },
      data: {
        ...rest,
        ...(stockData ?? {}),
        ...(gtin !== undefined ? { gtin } : {}),
        ...(offerEndsAt !== undefined ? { offerEndsAt } : {}),
        ...(expiresAt !== undefined ? { expiresAt } : {}),
        tags: normalizeTags(dto.tags),
        ...(categoryId ? { categoryId } : {}),
      },
      include: { category: { select: { id: true, name: true, color: true } } },
    });
    this.announceOffer(commerceId, current, updated);
    return updated;
  }

  /**
   * Avisa a los seguidores de la tienda cuando se abre una oferta nueva.
   * En segundo plano y sin fallar la edición del producto.
   */
  private announceOffer(
    commerceId: string,
    prev: { price: unknown; compareAtPrice: unknown } | null,
    product: any
  ) {
    if (
      product.forSale === false ||
      product.status !== ProductStatus.AVAILABLE
    ) {
      return;
    }
    // Quien guardó el producto como favorito recibe el aviso cuando el precio
    // baja de verdad, haya o no «oferta» marcada.
    const drop = prev ? priceDropPercent(prev.price, product.price) : null;
    if (drop !== null) {
      this.notifyFavoritersOfDrop(commerceId, product, prev!.price, drop).catch(
        (err) =>
          this.logger.warn(
            `No se pudo avisar la bajada a favoritos: ${err?.message ?? err}`
          )
      );
    }
    if (!startsNotifiableOffer(prev as any, product)) return;
    this.notifyFollowersOfOffer(commerceId, product).catch((err) =>
      this.logger.warn(`No se pudo avisar la oferta: ${err?.message ?? err}`)
    );
  }

  /**
   * Avisa a quienes tienen el producto en favoritos que su precio bajó. Máximo
   * un aviso por persona y producto al día: la reserva es atómica por favorito,
   * así que ediciones simultáneas o un sube-y-baja no repiten el aviso. El
   * dueño de la tienda y las cuentas suspendidas no reciben nada.
   */
  private async notifyFavoritersOfDrop(
    commerceId: string,
    product: any,
    previousPrice: unknown,
    percent: number
  ) {
    const commerce = await this.prisma.commerce.findUnique({
      where: { id: commerceId },
      select: {
        name: true,
        slug: true,
        isPublic: true,
        userId: true,
        settings: { select: { currency: true } },
      },
    });
    if (!commerce?.slug || !commerce.isPublic) return;

    const now = new Date();
    const cutoff = new Date(now.getTime() - FAVORITE_ALERT_COOLDOWN_MS);
    const favorites = await this.prisma.productFavorite.findMany({
      where: {
        productId: product.id,
        userId: { not: commerce.userId },
        user: { isActive: true },
        OR: [{ priceAlertAt: null }, { priceAlertAt: { lt: cutoff } }],
      },
      select: { userId: true },
      take: MAX_FAVORITE_ALERTS,
    });
    if (!favorites.length) return;

    const money = (n: unknown) =>
      commerce.settings?.currency === 'VES'
        ? `Bs. ${Number(n).toFixed(2)}`
        : `$${Number(n).toFixed(2)}`;
    const info = {
      productName: product.name,
      storeName: commerce.name,
      priceLabel: money(product.price),
      previousLabel: money(previousPrice),
      percent,
      link: `/loja/${commerce.slug}/p/${product.id}`,
    };
    for (let i = 0; i < favorites.length; i += 20) {
      await Promise.allSettled(
        favorites.slice(i, i + 20).map(async (f) => {
          const claimed = await this.prisma.productFavorite.updateMany({
            where: {
              userId: f.userId,
              productId: product.id,
              OR: [{ priceAlertAt: null }, { priceAlertAt: { lt: cutoff } }],
            },
            data: { priceAlertAt: now },
          });
          if (claimed.count === 1) {
            await this.notifications.notifyFavoritePriceDrop(f.userId, info);
          }
        })
      );
    }
  }

  private async notifyFollowersOfOffer(commerceId: string, product: any) {
    const commerce = await this.prisma.commerce.findUnique({
      where: { id: commerceId },
      select: {
        name: true,
        slug: true,
        isPublic: true,
        userId: true,
        settings: { select: { currency: true } },
      },
    });
    if (!commerce?.slug || !commerce.isPublic) return;

    // Como máximo un aviso por tienda y día. La reserva es atómica: dos
    // ediciones simultáneas no avisan dos veces.
    const now = new Date();
    const claimed = await this.prisma.commerce.updateMany({
      where: {
        id: commerceId,
        OR: [
          { offersNotifiedAt: null },
          {
            offersNotifiedAt: {
              lt: new Date(now.getTime() - OFFER_NOTICE_COOLDOWN_MS),
            },
          },
        ],
      },
      data: { offersNotifiedAt: now },
    });
    if (claimed.count === 0) return;

    const followers = await this.prisma.follow.findMany({
      where: { followingId: commerce.userId },
      select: { followerId: true },
      orderBy: { createdAt: 'desc' },
      take: MAX_OFFER_NOTICE_FOLLOWERS,
    });
    if (followers.length === 0) return;

    const money = (n: unknown) =>
      commerce.settings?.currency === 'VES'
        ? `Bs. ${Number(n).toFixed(2)}`
        : `$${Number(n).toFixed(2)}`;
    const info = {
      storeName: commerce.name,
      productName: product.name,
      priceLabel: money(product.price),
      previousLabel: money(product.compareAtPrice),
      percent: offerDiscountPercent(product.price, product.compareAtPrice) ?? 0,
      link: `/loja/${commerce.slug}/p/${product.id}`,
    };
    // En tandas: no abrir cientos de consultas a la vez.
    for (let i = 0; i < followers.length; i += 20) {
      await Promise.allSettled(
        followers
          .slice(i, i + 20)
          .map((f) => this.notifications.notifyStoreOffer(f.followerId, info))
      );
    }
  }

  async deleteProduct(userId: string, productId: string) {
    const commerceId = await this.getCommerceId(userId);
    await this.assertProductOwnership(productId, commerceId);
    await this.assertNotBundleComponent([productId]);
    await this.prisma.product.delete({ where: { id: productId } });
  }

  // Platos con receta: su disponibilidad la dan los insumos (al vender), no
  // su propio stock, así que nunca se derivan LOW/OUT_OF_STOCK de él.
  private async recipeDishIds(ids: string[]): Promise<Set<string>> {
    const rows = await this.prisma.productRecipeItem.findMany({
      where: { dishProductId: { in: ids } },
      select: { dishProductId: true },
      distinct: ['dishProductId'],
    });
    return new Set(rows.map((r) => r.dishProductId));
  }

  // Un producto que integra un pack no se puede borrar (FK Restrict): antes
  // eso explotaba como 500; ahora es un 409 que dice qué hacer.
  private async assertNotBundleComponent(productIds: string[]) {
    const used = await this.prisma.productBundleItem.count({
      where: { componentProductId: { in: productIds } },
    });
    if (used > 0) {
      throw new ConflictException(
        'No puedes eliminar un producto que forma parte de un pack. Quítalo del pack primero.'
      );
    }
    const inRecipes = await this.prisma.productRecipeItem.count({
      where: { ingredientProductId: { in: productIds } },
    });
    if (inRecipes > 0) {
      throw new ConflictException(
        'No puedes eliminar un producto que es insumo de una receta. Quítalo de la receta primero.'
      );
    }
  }

  // ─── Bulk actions ───────────────────────────────────────────────────────────
  // Todas filtran por `commerceId` directo en el `where` en vez de validar
  // ownership uno por uno (como el resto del service) — con updateMany/
  // deleteMany, cualquier id que no sea del comercio simplemente no matchea
  // ninguna fila, sin necesidad de un loop de asserts. `count` en la
  // respuesta permite al frontend avisar si algún id fue ignorado (ej. ya
  // borrado por otra pestaña).

  async bulkToggleStatus(
    userId: string,
    productIds: string[],
    makeAvailable: boolean
  ) {
    const commerceId = await this.getCommerceId(userId);
    if (makeAvailable) await this.assertOwnerCanPublish(commerceId);
    if (!makeAvailable) {
      const result = await this.prisma.product.updateMany({
        where: { id: { in: productIds }, commerceId },
        data: { status: ProductStatus.UNAVAILABLE },
      });
      return { updated: result.count };
    }
    // Al reactivar, el estado sale del stock real: antes un producto con
    // stock 0 quedaba AVAILABLE y se podía vender sin existencias.
    const products = await this.prisma.product.findMany({
      where: { id: { in: productIds }, commerceId },
      select: { id: true, stock: true, minStock: true, isBundle: true },
    });
    const dishes = await this.recipeDishIds(products.map((p) => p.id));
    await this.prisma.$transaction(
      products.map((p) =>
        this.prisma.product.update({
          where: { id: p.id },
          data: {
            status:
              p.isBundle || dishes.has(p.id)
                ? ProductStatus.AVAILABLE
                : deriveStockStatus(p.stock, p.minStock),
          },
        })
      )
    );
    return { updated: products.length };
  }

  async bulkDelete(userId: string, productIds: string[]) {
    const commerceId = await this.getCommerceId(userId);
    await this.assertNotBundleComponent(productIds);
    const result = await this.prisma.product.deleteMany({
      where: { id: { in: productIds }, commerceId },
    });
    return { deleted: result.count };
  }

  async bulkMoveCategory(
    userId: string,
    productIds: string[],
    categoryId: string
  ) {
    const commerceId = await this.getCommerceId(userId);
    await this.assertCategoryOwnership(categoryId, commerceId);
    const result = await this.prisma.product.updateMany({
      where: { id: { in: productIds }, commerceId },
      data: { categoryId },
    });
    return { updated: result.count };
  }

  // ─── Bundles (packs) ────────────────────────────────────────────────────────

  async createBundle(userId: string, dto: CreateBundleDto) {
    assertBusinessText(dto.name, dto.description);
    const commerceId = await this.getCommerceId(userId);
    await this.planLimits.assertProductLimit(userId, commerceId);
    await this.assertCategoryOwnership(dto.categoryId, commerceId);

    const componentIds = dto.items.map((i) => i.productId);
    if (new Set(componentIds).size !== componentIds.length) {
      throw new ConflictException(
        'No puedes repetir el mismo producto como componente del pack'
      );
    }

    const components = await this.prisma.product.findMany({
      where: { id: { in: componentIds } },
      select: { id: true, commerceId: true, isBundle: true },
    });
    if (components.length !== componentIds.length) {
      throw new NotFoundException(
        'Alguno de los productos seleccionados no existe'
      );
    }
    for (const c of components) {
      if (c.commerceId !== commerceId) {
        throw new ForbiddenException(
          'Todos los componentes deben ser productos de tu propio comercio'
        );
      }
      // Sin bundles anidados: mantiene el descuento de stock en un solo
      // nivel (ver CatalogService.createOrder, que resuelve isBundle una vez).
      if (c.isBundle) {
        throw new ConflictException(
          'Un pack no puede tener otro pack como componente'
        );
      }
    }

    return this.prisma.product.create({
      data: {
        name: dto.name,
        description: dto.description,
        price: dto.price,
        image: dto.image,
        categoryId: dto.categoryId,
        commerceId,
        isBundle: true,
        forSale: true,
        bundleItems: {
          create: dto.items.map((i) => ({
            componentProductId: i.productId,
            quantity: i.quantity,
          })),
        },
      },
      include: {
        category: { select: { id: true, name: true, color: true } },
        bundleItems: {
          include: {
            componentProduct: {
              select: { id: true, name: true, price: true, image: true },
            },
          },
        },
      },
    });
  }

  // ─── Recetas (v1) ───────────────────────────────────────────────────────────

  private recipeSelect = {
    id: true,
    quantity: true,
    ingredientProduct: {
      select: {
        id: true,
        name: true,
        unit: true,
        stock: true,
        image: true,
        cost: true,
      },
    },
  } as const;

  async getRecipe(userId: string, productId: string) {
    const commerceId = await this.getCommerceId(userId);
    await this.assertProductOwnership(productId, commerceId);
    const items = await this.prisma.productRecipeItem.findMany({
      where: { dishProductId: productId },
      select: this.recipeSelect,
      orderBy: { id: 'asc' },
    });
    // Cuántos platos alcanzan con el stock actual de insumos.
    const producible = items.length
      ? Math.min(
          ...items.map((i) =>
            Math.floor(i.ingredientProduct.stock / i.quantity)
          )
        )
      : null;
    // Costo estimado del plato = Σ costo del insumo × cantidad por plato.
    const estimatedCost = items.length
      ? Math.round(
          items.reduce(
            (acc, i) => acc + Number(i.ingredientProduct.cost) * i.quantity,
            0
          ) * 100
        ) / 100
      : null;
    return { items, producible, estimatedCost };
  }

  async setRecipe(userId: string, productId: string, dto: SetRecipeDto) {
    const commerceId = await this.getCommerceId(userId);
    const dish = await this.assertProductOwnership(productId, commerceId);
    if (dish.isBundle) {
      throw new ConflictException('Un pack no puede tener receta');
    }
    const ids = dto.items.map((i) => i.ingredientProductId);
    if (new Set(ids).size !== ids.length) {
      throw new ConflictException('No repitas un insumo en la receta');
    }
    if (ids.includes(productId)) {
      throw new ConflictException('Un plato no puede ser su propio insumo');
    }
    if (ids.length) {
      const ingredients = await this.prisma.product.findMany({
        where: { id: { in: ids } },
        select: {
          id: true,
          commerceId: true,
          isBundle: true,
          recipeItems: { select: { id: true }, take: 1 },
        },
      });
      if (ingredients.length !== ids.length) {
        throw new NotFoundException('Alguno de los insumos no existe');
      }
      for (const ing of ingredients) {
        if (ing.commerceId !== commerceId) {
          throw new ForbiddenException(
            'Todos los insumos deben ser productos de tu propio comercio'
          );
        }
        // Sin anidar: el descuento se resuelve en un solo nivel.
        if (ing.isBundle || ing.recipeItems.length > 0) {
          throw new ConflictException(
            'Un insumo no puede ser un pack ni otro plato con receta'
          );
        }
      }
      // Un producto que ya es insumo de otra receta no puede tener receta.
      const usedAsIngredient = await this.prisma.productRecipeItem.count({
        where: { ingredientProductId: productId },
      });
      if (usedAsIngredient > 0) {
        throw new ConflictException(
          'Este producto es insumo de otra receta y no puede tener receta propia'
        );
      }
    }
    await this.prisma.$transaction([
      this.prisma.productRecipeItem.deleteMany({
        where: { dishProductId: productId },
      }),
      this.prisma.productRecipeItem.createMany({
        data: dto.items.map((i) => ({
          dishProductId: productId,
          ingredientProductId: i.ingredientProductId,
          quantity: i.quantity,
        })),
      }),
    ]);
    // El estado del plato deja de depender de su propio stock mientras tenga
    // receta (y vuelve a depender de él si se la quitan). Un plato pausado
    // (UNAVAILABLE) sigue pausado.
    if (dish.status !== ProductStatus.UNAVAILABLE) {
      await this.prisma.product.update({
        where: { id: productId },
        data: {
          status: dto.items.length
            ? ProductStatus.AVAILABLE
            : deriveStockStatus(dish.stock, dish.minStock),
        },
      });
    }
    return this.getRecipe(userId, productId);
  }

  async updateProductImage(userId: string, productId: string, image: string) {
    const commerceId = await this.getCommerceId(userId);
    await this.assertProductOwnership(productId, commerceId);
    return this.prisma.product.update({
      where: { id: productId },
      data: { image },
      include: { category: { select: { id: true, name: true, color: true } } },
    });
  }

  async updateStock(userId: string, productId: string, dto: UpdateStockDto) {
    const commerceId = await this.getCommerceId(userId);
    const product = await this.assertProductOwnership(productId, commerceId);
    if (product.isBundle) {
      throw new ConflictException(
        'El stock de un pack vive en sus componentes; ajústalo allí'
      );
    }

    // Operaciones atómicas en BD: antes era leer-calcular-escribir y dos
    // ajustes concurrentes (o una venta en medio) pisaban stock.
    const where = { id: productId, commerceId };
    if (dto.type === StockUpdateType.ADD) {
      await this.prisma.product.updateMany({
        where,
        data: { stock: { increment: dto.quantity } },
      });
    } else if (dto.type === StockUpdateType.SUBTRACT) {
      const done = await this.prisma.product.updateMany({
        where: { ...where, stock: { gte: dto.quantity } },
        data: { stock: { decrement: dto.quantity } },
      });
      if (done.count === 0) {
        await this.prisma.product.updateMany({ where, data: { stock: 0 } });
      }
    } else {
      // Fijar la cantidad es un conteo nuevo: ya no hay «parte vendida».
      await this.prisma.product.updateMany({
        where,
        data: { stock: dto.quantity, stockFraction: 0 },
      });
    }

    const fresh = await this.assertProductOwnership(productId, commerceId);
    // Un producto pausado (UNAVAILABLE, a mano o por deuda) sigue pausado
    // aunque se reponga: reponer no puede saltarse la suspensión.
    const isDish = (await this.recipeDishIds([productId])).has(productId);
    const newStatus =
      fresh.status === ProductStatus.UNAVAILABLE
        ? ProductStatus.UNAVAILABLE
        : isDish
          ? ProductStatus.AVAILABLE
          : deriveStockStatus(fresh.stock, fresh.minStock);

    const updated = await this.prisma.product.update({
      where: { id: productId },
      data: {
        status: newStatus,
        // Sin unidades enteras no queda parte vendida de la unidad en curso.
        ...(fresh.stock === 0 ? { stockFraction: 0 } : {}),
      },
      include: { category: { select: { id: true, name: true, color: true } } },
    });

    if (
      newStatus === ProductStatus.LOW_STOCK ||
      newStatus === ProductStatus.OUT_OF_STOCK
    ) {
      this.notifications
        .notifyLowStock(commerceId, product.name, updated.stock)
        .catch(() => null);
    }

    return updated;
  }

  async toggleProductStatus(userId: string, productId: string) {
    const commerceId = await this.getCommerceId(userId);
    const product = await this.assertProductOwnership(productId, commerceId);

    const reactivating = product.status === ProductStatus.UNAVAILABLE;
    // Sólo UNAVAILABLE ↔ activo; antes LOW_STOCK/OUT_OF_STOCK pasaban a
    // AVAILABLE al pulsar el interruptor.
    const newStatus: ProductStatus = !reactivating
      ? ProductStatus.UNAVAILABLE
      : product.isBundle ||
          (await this.recipeDishIds([productId])).has(productId)
        ? ProductStatus.AVAILABLE
        : deriveStockStatus(product.stock, product.minStock);
    if (reactivating) await this.assertOwnerCanPublish(commerceId);
    return this.prisma.product.update({
      where: { id: productId },
      data: { status: newStatus },
      include: { category: { select: { id: true, name: true, color: true } } },
    });
  }
}
