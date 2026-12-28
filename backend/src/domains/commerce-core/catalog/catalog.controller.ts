import { EmailVerifiedGuard } from '../../../common/guards/email-verified.guard';
import {
  Controller,
  Get,
  HttpCode,
  Post,
  Put,
  Delete,
  Patch,
  Param,
  Query,
  Body,
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { RateLimit } from '../../../common/guards/rate-limit.guard';
import { CatalogService } from './catalog.service';
import { FavoritesService } from './favorites.service';
import { LoyaltyService } from './loyalty.service';
import { SyncFavoritesDto } from './dto/sync-favorites.dto';
import { SponsoredPlacementsService } from './sponsored-placements.service';
import { StockNoticesService } from './stock-notices.service';
import { WantedService } from './wanted.service';
import { PlatformDeliveryService } from './platform-delivery.service';
import {
  CreateWantedDto,
  RespondWantedDto,
  UnmetSearchDto,
} from './dto/wanted.dto';
import { CreateStockNoticeDto } from './dto/create-stock-notice.dto';
import { PurchaseSponsoredPlacementDto } from './dto/purchase-sponsored-placement.dto';
import { RequireKycOperation } from '../../../common/decorators/require-kyc-operation.decorator';
import { QueryCatalogDto, CatalogKind } from './dto/query-catalog.dto';
import { CreateCatalogOrderDto } from './dto/create-catalog-order.dto';
import { RecordStoreViewDto } from './dto/record-store-view.dto';
import { QueryDirectoryDto } from './dto/query-directory.dto';
import { OptionalJwtAuthGuard } from '../../../common/guards/optional-jwt-auth.guard';
import { assertGuestPage } from '../../../common/utils/guest-limits.util';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { KycApprovedGuard } from '../../../common/guards/kyc-approved.guard';
import { CapabilityGuard } from '../../../common/guards/capability.guard';
import { RequireCapability } from '../../../common/decorators/require-capability.decorator';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { CatalogOrderStatus, CommerceSector } from '@prisma/client';
import { CommerceResolverService } from '../../../common/commerce-resolver/commerce-resolver.service';

function parseKind(kind?: string): CatalogKind | undefined {
  return kind === CatalogKind.PREPARED || kind === CatalogKind.GROCERY
    ? kind
    : undefined;
}

function parseSector(sector?: string): CommerceSector | undefined {
  return Object.values(CommerceSector).includes(sector as CommerceSector)
    ? (sector as CommerceSector)
    : undefined;
}

@Controller('catalog')
export class CatalogController {
  constructor(
    private readonly catalogService: CatalogService,
    private readonly commerceResolver: CommerceResolverService,
    private readonly sponsored: SponsoredPlacementsService,
    private readonly stockNotices: StockNoticesService,
    private readonly wanted: WantedService,
    private readonly platformDelivery: PlatformDeliveryService,
    private readonly favorites: FavoritesService,
    private readonly loyalty: LoyaltyService
  ) {}

  @Get('categories')
  @UseGuards(OptionalJwtAuthGuard)
  getCategories(
    @Query('kind') kind?: CatalogKind,
    @Query('commerceId') commerceId?: string,
    @CurrentUser() user?: any,
    @Query('sector') sector?: string
  ) {
    return this.catalogService.getCategories(
      parseKind(kind),
      commerceId && commerceId.length <= 64 ? commerceId : undefined,
      user?.id,
      parseSector(sector)
    );
  }

  @Get('commerces')
  @UseGuards(OptionalJwtAuthGuard)
  getCommerces(
    @Query('kind') kind?: CatalogKind,
    @Query('sector') sector?: string
  ) {
    return this.catalogService.getCommerces(
      parseKind(kind),
      parseSector(sector)
    );
  }

  // Tira «Tiendas cerca» de Descubrir: ordenadas por cercanía a la ubicación
  // guardada del comprador (o lo más reciente si no la tiene).
  @Get('nearby-commerces')
  @UseGuards(OptionalJwtAuthGuard)
  getNearbyCommerces(
    @CurrentUser() user?: { id: string },
    @Query('kind') kind?: CatalogKind,
    @Query('sector') sector?: string,
    @Query('limit') limit?: string
  ) {
    return this.catalogService.getNearbyCommerces(
      user?.id,
      parseKind(kind),
      parseSector(sector),
      limit ? Number(limit) : undefined
    );
  }

  @Get('sector-counts')
  @UseGuards(OptionalJwtAuthGuard)
  getSectorCounts() {
    return this.catalogService.getSectorCounts();
  }

  @Get('kind-counts')
  @UseGuards(OptionalJwtAuthGuard)
  getKindCounts() {
    return this.catalogService.getKindCounts();
  }

  // Directorio público de negocios (sin sesión): búsqueda + localidad.
  @Get('directory')
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  getDirectory(@Query() dto: QueryDirectoryDto) {
    return this.catalogService.getDirectory(dto);
  }

  // Público y sin sesión: alimenta /sitemap.xml del frontend.
  @Get('sitemap')
  getSitemap() {
    return this.catalogService.getSitemapEntries();
  }

  @Get('store/:slug')
  @UseGuards(OptionalJwtAuthGuard)
  getStoreBySlug(@Param('slug') slug: string, @CurrentUser() user: any) {
    return this.catalogService.getStoreBySlug(slug, user?.id);
  }

  // Cuenta una visita (solo un contador diario, sin datos del visitante).
  // Pública y con límite por IP; nunca responde con error de negocio.
  @Post('store/:slug/view')
  @HttpCode(204)
  @Throttle({ default: { limit: 40, ttl: 60000 } })
  @UseGuards(OptionalJwtAuthGuard)
  async recordStoreView(
    @Param('slug') slug: string,
    @Body() dto: RecordStoreViewDto,
    @CurrentUser() user: any
  ) {
    await this.catalogService.recordStoreView(slug, dto.productId, user?.id);
  }

  // Cuenta un contacto (toque en WhatsApp, redes o teléfono). Igual que la
  // visita: contador diario, pública y con límite por IP.
  @Post('store/:slug/contact')
  @HttpCode(204)
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @UseGuards(OptionalJwtAuthGuard)
  async recordStoreContact(
    @Param('slug') slug: string,
    @CurrentUser() user: any
  ) {
    await this.catalogService.recordStoreContact(slug, user?.id);
  }

  // Visitas y pedidos del comercio del usuario (panel "Mi tienda").
  @Get('my-store/stats')
  @UseGuards(JwtAuthGuard, PermissionsGuard, CapabilityGuard)
  @RequireCapability('HAS_COMMERCE')
  @RequirePermission('catalog:manage_orders')
  async getMyStoreStats(
    @CurrentUser() user: any,
    @Query('days') days?: string
  ) {
    const commerceId = await this.commerceResolver.resolve(user.id);
    return this.catalogService.getStoreStats(
      commerceId,
      days ? parseInt(days, 10) : 30
    );
  }

  // Productos patrocinados de /s: precios y saldo, mis puestos y compra.
  @Get('sponsored/quote')
  @UseGuards(JwtAuthGuard, PermissionsGuard, CapabilityGuard)
  @RequireCapability('HAS_COMMERCE')
  sponsoredQuote(@CurrentUser() user: any) {
    return this.sponsored.quote(user.id);
  }

  @Get('sponsored/mine')
  @UseGuards(JwtAuthGuard, PermissionsGuard, CapabilityGuard)
  @RequireCapability('HAS_COMMERCE')
  sponsoredMine(@CurrentUser() user: any) {
    return this.sponsored.listMine(user.id);
  }

  @Post('sponsored')
  @UseGuards(JwtAuthGuard, PermissionsGuard, CapabilityGuard)
  @RequireCapability('HAS_COMMERCE')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  purchaseSponsored(
    @Body() dto: PurchaseSponsoredPlacementDto,
    @CurrentUser() user: any
  ) {
    return this.sponsored.purchase(user.id, dto.productId, dto.days);
  }

  // Avisos de disponibilidad a los seguidores («llegaron cilindros de gas»).
  @Get('stock-notices/mine')
  @UseGuards(JwtAuthGuard, PermissionsGuard, CapabilityGuard)
  @RequireCapability('HAS_COMMERCE')
  stockNoticesMine(@CurrentUser() user: any) {
    return this.stockNotices.listMine(user.id);
  }

  @Post('stock-notices')
  @UseGuards(JwtAuthGuard, PermissionsGuard, CapabilityGuard)
  @RequireCapability('HAS_COMMERCE')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  createStockNotice(
    @Body() dto: CreateStockNoticeDto,
    @CurrentUser() user: any
  ) {
    return this.stockNotices.create(user.id, dto.text);
  }

  // Búsqueda de productos sin resultados → demanda para Oportunidades. Pública
  // y anónima, con límite por IP; el cliente la envía cuando la persona dejó de
  // escribir y sigue sin resultados (no por cada tecla).
  @Post('unmet-search')
  @HttpCode(204)
  @UseGuards(OptionalJwtAuthGuard)
  @RateLimit({
    windowMs: 60_000,
    maxRequests: 20,
    keyGenerator: (req) => `catalog:unmet-search:${req.ip}`,
  })
  recordUnmetSearch(@Body() dto: UnmetSearchDto, @CurrentUser() user?: any) {
    // fire-and-forget: es una señal estadística, nunca debe frenar ni romper la búsqueda.
    this.wanted.recordUnmetSearch(dto.query, user?.id).catch(() => {});
  }

  // «Se busca»: el comprador publica lo que necesita y los comercios responden.
  @Post('wanted')
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  createWanted(@Body() dto: CreateWantedDto, @CurrentUser() user: any) {
    return this.wanted.create(user.id, dto);
  }

  @Get('wanted/mine')
  @UseGuards(JwtAuthGuard)
  wantedMine(@CurrentUser() user: any) {
    return this.wanted.listMine(user.id);
  }

  @Patch('wanted/:id/close')
  @UseGuards(JwtAuthGuard)
  closeWanted(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: any
  ) {
    return this.wanted.close(user.id, id);
  }

  // Lo ve quien puede responder: un comercio o un prestador con servicio activo
  // (WantedService.responder lo comprueba; cualquier otra cuenta recibe 403).
  @Get('wanted/feed')
  @UseGuards(JwtAuthGuard)
  wantedFeed(@CurrentUser() user: any) {
    return this.wanted.feed(user.id);
  }

  @Post('wanted/:id/respond')
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  respondWanted(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RespondWantedDto,
    @CurrentUser() user: any
  ) {
    return this.wanted.respond(user.id, id, dto.message);
  }

  @Get('tags')
  @UseGuards(OptionalJwtAuthGuard)
  getTags(@Query('q') q?: string) {
    return this.catalogService.getPopularTags(q);
  }

  // Público: sin sesión se limita la profundidad de páginas y el ritmo (por IP).
  @Get('products')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @UseGuards(OptionalJwtAuthGuard)
  getProducts(@Query() dto: QueryCatalogDto, @CurrentUser() user: any) {
    assertGuestPage(user, dto.page);
    return this.catalogService.getProducts(dto, user?.id);
  }

  // ─── Favoritos del cliente (guardados en su cuenta) ─────────────────────
  @Get('favorites')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @UseGuards(JwtAuthGuard)
  listFavorites(@CurrentUser() user: any) {
    return this.favorites.list(user.id);
  }

  @Post('favorites/sync')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseGuards(JwtAuthGuard)
  syncFavorites(@CurrentUser() user: any, @Body() dto: SyncFavoritesDto) {
    return this.favorites.sync(user.id, dto.productIds);
  }

  @Put('favorites/:productId')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @UseGuards(JwtAuthGuard)
  addFavorite(@Param('productId') productId: string, @CurrentUser() user: any) {
    return this.favorites.add(user.id, productId);
  }

  @Delete('favorites/:productId')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @UseGuards(JwtAuthGuard)
  removeFavorite(
    @Param('productId') productId: string,
    @CurrentUser() user: any
  ) {
    return this.favorites.remove(user.id, productId);
  }

  @Get('products/:id/offers')
  @UseGuards(OptionalJwtAuthGuard)
  getProductOffers(@Param('id') id: string, @CurrentUser() user: any) {
    return this.catalogService.getProductOffers(id, user?.id);
  }

  @Get('products/:id')
  @UseGuards(OptionalJwtAuthGuard)
  getProduct(@Param('id') id: string, @CurrentUser() user: any) {
    return this.catalogService.getProduct(id, user?.id);
  }

  // Sin KYC al pedir: no mueve dinero. Se exige al pagar, por encima del
  // umbral (ManualPaymentsService.assertBuyerKyc).
  @Post('orders')
  @RequireKycOperation('catalog.order')
  @UseGuards(JwtAuthGuard, EmailVerifiedGuard, KycApprovedGuard)
  createOrder(@Body() dto: CreateCatalogOrderDto, @CurrentUser() user: any) {
    return this.catalogService.createOrder(dto, user.id);
  }

  @Get('orders/mine')
  @UseGuards(JwtAuthGuard)
  async getMyOrders(
    @CurrentUser() user: any,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string
  ) {
    // Mismo resolvedor que PATCH status: si algún día un comercio admite
    // varias cuentas, listar y atender pedidos cambian a la vez.
    const commerceId = await this.commerceResolver.find(user.id);
    if (!commerceId)
      return { data: [], total: 0, page: 1, limit: 50, totalPages: 0 };
    const [orders, platformDeliveryEnabled] = await Promise.all([
      this.catalogService.getOrdersForCommerce(commerceId, {
        status,
        page: page ? parseInt(page) : 1,
        limit: limit ? parseInt(limit) : 50,
      }),
      this.platformDelivery.isEnabled(commerceId),
    ]);
    return {
      ...(await this.platformDelivery.attach(orders)),
      platformDeliveryEnabled,
    };
  }

  // Pide un repartidor de la plataforma para un pedido a domicilio (comercios
  // con «Repartidores de WorkPlace» activado).
  @Post('orders/:id/request-delivery')
  @UseGuards(JwtAuthGuard, PermissionsGuard, CapabilityGuard)
  @RequireCapability('HAS_COMMERCE')
  @RequirePermission('catalog:manage_orders')
  async requestDelivery(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: any
  ) {
    const commerceId = await this.commerceResolver.resolve(user.id);
    return this.platformDelivery.requestForOrder(id, commerceId);
  }

  @Patch('orders/:id/status')
  @UseGuards(JwtAuthGuard, PermissionsGuard, CapabilityGuard)
  @RequireCapability('HAS_COMMERCE')
  @RequirePermission('catalog:manage_orders')
  async updateOrderStatus(
    @Param('id') id: string,
    @Body('status') status: CatalogOrderStatus,
    @CurrentUser() user: any
  ) {
    const commerceId = await this.commerceResolver.resolve(user.id);
    return this.catalogService.updateOrderStatus(id, commerceId, status);
  }

  @Patch('orders/:id/delivered')
  @UseGuards(JwtAuthGuard, PermissionsGuard, CapabilityGuard)
  @RequireCapability('HAS_COMMERCE')
  @RequirePermission('catalog:manage_orders')
  async markDelivered(@Param('id') id: string, @CurrentUser() user: any) {
    const commerceId = await this.commerceResolver.resolve(user.id);
    return this.catalogService.markOrderDelivered(id, commerceId);
  }

  // El comercio deja de atender a un comprador (pedidos falsos o abusivos).
  @Post('orders/:id/block-buyer')
  @UseGuards(JwtAuthGuard, PermissionsGuard, CapabilityGuard)
  @RequireCapability('HAS_COMMERCE')
  @RequirePermission('catalog:manage_orders')
  async blockBuyer(
    @Param('id') id: string,
    @Body('reason') reason: string | undefined,
    @CurrentUser() user: any
  ) {
    const commerceId = await this.commerceResolver.resolve(user.id);
    return this.catalogService.blockBuyerFromOrder(id, commerceId, reason);
  }

  @Get('blocked-buyers')
  @UseGuards(JwtAuthGuard, PermissionsGuard, CapabilityGuard)
  @RequireCapability('HAS_COMMERCE')
  @RequirePermission('catalog:manage_orders')
  async listBlockedBuyers(@CurrentUser() user: any) {
    const commerceId = await this.commerceResolver.resolve(user.id);
    return this.catalogService.listBlockedBuyers(commerceId);
  }

  @Delete('blocked-buyers/:userId')
  @UseGuards(JwtAuthGuard, PermissionsGuard, CapabilityGuard)
  @RequireCapability('HAS_COMMERCE')
  @RequirePermission('catalog:manage_orders')
  async unblockBuyer(
    @Param('userId') userId: string,
    @CurrentUser() user: any
  ) {
    const commerceId = await this.commerceResolver.resolve(user.id);
    return this.catalogService.unblockBuyer(commerceId, userId);
  }

  @Patch('orders/:id/confirm-completion')
  @UseGuards(JwtAuthGuard)
  confirmCompletion(@Param('id') id: string, @CurrentUser() user: any) {
    return this.catalogService.confirmOrderCompletion(id, user.id);
  }

  // El comprador cancela mientras el comercio no lo atendió (PENDING/SEEN);
  // si había garantía se le reembolsa.
  @Patch('orders/:id/cancel')
  @UseGuards(JwtAuthGuard)
  cancelOrder(@Param('id') id: string, @CurrentUser() user: any) {
    return this.catalogService.cancelOrderByBuyer(id, user.id);
  }

  @Patch('orders/:id/dispute')
  @UseGuards(JwtAuthGuard)
  disputeOrder(
    @Param('id') id: string,
    @CurrentUser() user: any,
    @Body('reason') reason: string
  ) {
    return this.catalogService.disputeOrder(id, user.id, reason);
  }

  // Tarjetas de sellos de la persona (tiendas donde ya compró y que tienen programa).
  @Get('loyalty/mine')
  @UseGuards(JwtAuthGuard)
  getMyLoyaltyCards(@CurrentUser() user: any) {
    return this.loyalty.getMyCards(user.id);
  }

  // Programa de una tienda y el avance de esta persona (para el pedido).
  @Get('loyalty/store/:commerceId')
  @UseGuards(JwtAuthGuard)
  getLoyaltyForStore(
    @Param('commerceId') commerceId: string,
    @CurrentUser() user: any
  ) {
    return this.loyalty.getStoreCard(user.id, commerceId);
  }

  // Tarjetas «Volver a pedir» de Descubrir (una por tienda, favoritas primero).
  @Get('reorder-suggestions')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @UseGuards(JwtAuthGuard)
  getReorderSuggestions(@CurrentUser() user: any) {
    return this.catalogService.getReorderSuggestions(user.id);
  }

  // «Pedir de nuevo»: lo de un pedido anterior con el precio y la
  // disponibilidad de hoy (el pedido viejo no se toca).
  @Get('orders/:id/reorder')
  @UseGuards(JwtAuthGuard)
  getReorder(@Param('id') id: string, @CurrentUser() user: any) {
    return this.catalogService.getReorder(id, user.id);
  }

  // Lo mismo para un pedido de comida registrado a nombre de la persona
  // (se enlaza por correo verificado).
  @Get('food-orders/:id/reorder')
  @UseGuards(JwtAuthGuard)
  getFoodReorder(@Param('id') id: string, @CurrentUser() user: any) {
    return this.catalogService.getReorderFromFoodOrder(id, {
      id: user.id,
      email: user.email,
      emailVerified: !!user.emailVerified,
    });
  }

  @Get('orders/sent')
  @UseGuards(JwtAuthGuard)
  async getOrdersSent(
    @CurrentUser() user: any,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string
  ) {
    return this.platformDelivery.attach(
      await this.catalogService.getOrdersSentByRequester(user.id, {
        status,
        page: page ? parseInt(page) : 1,
        limit: limit ? parseInt(limit) : 50,
      })
    );
  }
}
